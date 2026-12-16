/**
 * ==============================================================================
 * VIASA SYSTEM - ENGINE CRUD DE CATEGORÍAS DE PROVEEDORES + SINCRONIZACIÓN
 * ==============================================================================
 * Controla la gestión interactiva del campo "Categoría Principal: *" en el
 * modal Agregar / Editar Proveedor:
 *   - openAddCategoryModal()
 *   - openModifyCategoryModal()
 *   - openDeleteCategoryConfirm()
 *   - Persistencia en IndexedDB (store 'provider_categories' + 'categorias_proveedores')
 *   - Endpoints REST: POST / PUT /:id / DELETE /:id / GET /api/v1/provider-categories
 *   - Sincronización en tiempo real multi-nodo (WebSocket + BroadcastChannel + Outbox)
 */
(function (window, document) {
    'use strict';

    const STORAGE_KEY_PRIMARY = 'viasa_provider_categories_v1';
    const STORAGE_KEY_LEGACY = 'viasa_categorias_proveedores_v1';

    const DEFAULT_CATEGORIES = [
        { id: 'PRVCAT-001', name: 'Harinas y Trigo', icono: '🌾' },
        { id: 'PRVCAT-002', name: 'Grasas y Mantequillas', icono: '🧈' },
        { id: 'PRVCAT-003', name: 'Levaduras y Cultivos', icono: '🍞' },
        { id: 'PRVCAT-004', name: 'Azúcares y Melados', icono: '🍯' },
        { id: 'PRVCAT-005', name: 'Lácteos y Quesos', icono: '🧀' },
        { id: 'PRVCAT-006', name: 'Jamones y Embutidos', icono: '🥓' },
        { id: 'PRVCAT-007', name: 'Frutos Secos y Semillas', icono: '🌰' },
        { id: 'PRVCAT-008', name: 'Conservas y Aceitunas', icono: '🫒' },
        { id: 'PRVCAT-009', name: 'Dulces y Rellenos', icono: '🍬' },
        { id: 'PRVCAT-010', name: 'Mejoradores y Sal', icono: '🧪' }
    ];

    function normalizeName(val) {
        return String(val == null ? '' : val).trim().replace(/\s+/g, ' ');
    }

    function escapeHtml(val) {
        return String(val == null ? '' : val)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function getDeviceId() {
        if (window.ViasaCloudDataSync && window.ViasaCloudDataSync.nodeId) {
            return String(window.ViasaCloudDataSync.nodeId);
        }
        if (window.ViasaStorage && typeof window.ViasaStorage.getDeviceId === 'function') {
            return String(window.ViasaStorage.getDeviceId());
        }
        return 'WEB-NODE';
    }

    function showToast(message, type = 'success') {
        if (window.ViasaApp && typeof window.ViasaApp.mostrarNotificacionToast === 'function') {
            window.ViasaApp.mostrarNotificacionToast(message, type);
            return;
        }
        let container = document.getElementById('viasa-toast-container');
        if (!container) {
            container = document.createElement('div');
            container.id = 'viasa-toast-container';
            container.style.cssText = 'position: fixed; bottom: 24px; right: 24px; z-index: 999999; display: flex; flex-direction: column; gap: 10px; pointer-events: none;';
            document.body.appendChild(container);
        }
        const toast = document.createElement('div');
        const bg = type === 'success' ? '#065f46' : type === 'warning' ? '#78350f' : type === 'danger' ? '#7f1d1d' : '#1e293b';
        const border = type === 'success' ? '#10b981' : type === 'warning' ? '#f59e0b' : type === 'danger' ? '#ef4444' : '#38bdf8';
        toast.style.cssText = `background: ${bg}; border: 1.5px solid ${border}; color: #fff; padding: 12px 18px; border-radius: 10px; font-size: 0.85rem; font-weight: 700; box-shadow: 0 8px 24px rgba(0,0,0,0.45); pointer-events: auto;`;
        toast.textContent = message;
        container.appendChild(toast);
        setTimeout(() => toast.remove(), 4000);
    }

    class ProviderCategoriesEngine {
        constructor() {
            this.categories = [];
            this.currentCategoryId = null;
            this._boundDom = false;
            this._submitting = false;
        }

        normalizeRecord(rec, fallbackSyncStatus = 'synced') {
            const name = normalizeName(rec && (rec.name ?? rec.nombre ?? ''));
            const nowIso = new Date().toISOString();
            const createdAt = (rec && (rec.created_at || rec.last_modified_at)) || nowIso;
            const updatedAt = (rec && (rec.updated_at || rec.last_modified_at)) || nowIso;
            return {
                id: String((rec && rec.id) || `PRVCAT-${Date.now().toString(36).toUpperCase()}`),
                name,
                nombre: name,
                icono: normalizeName(rec && (rec.icono ?? rec.icon ?? '')) || '🏷️',
                activo: !rec || rec.activo !== false,
                created_at: createdAt,
                updated_at: updatedAt,
                last_modified_at: updatedAt,
                device_id: String((rec && rec.device_id) || getDeviceId()),
                sync_status: (rec && rec.sync_status) || fallbackSyncStatus
            };
        }

        async _apiRequest(method = 'GET', id = '', payload = null) {
            const sync = window.ViasaCloudDataSync;
            const isLocalHost = window.location && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
            const allowRemote = Boolean((sync && sync.backendAvailable) || isLocalHost);
            if (!allowRemote || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
                return { supported: false };
            }
            const base = ((sync && sync.cloudServerUrl) || (window.location && window.location.origin) || '').replace(/\/+$/, '');
            if (!base || !/^https?:/.test(base)) {
                return { supported: false };
            }
            const suffix = id ? `/${encodeURIComponent(id)}` : '';
            const url = `${base}/api/v1/provider-categories${suffix}`;
            try {
                const headers = { 'X-VIASA-Device-Id': getDeviceId() };
                const opts = { method, cache: 'no-store', headers };
                if (payload && method !== 'GET') {
                    headers['Content-Type'] = 'application/json';
                    opts.body = JSON.stringify(payload);
                }
                const res = await fetch(url, opts);
                const ct = (res.headers && res.headers.get('content-type')) || '';
                if (!ct.includes('application/json')) {
                    return { supported: false, status: res.status };
                }
                const data = await res.json();
                return { supported: true, ok: res.ok, status: res.status, data };
            } catch (err) {
                return { supported: false, error: err && err.message };
            }
        }

        _writeLocalStorageMirrors(list) {
            try {
                const json = JSON.stringify(list);
                localStorage.setItem(STORAGE_KEY_PRIMARY, json);
                localStorage.setItem(STORAGE_KEY_LEGACY, json);
            } catch (_) {}
        }

        async _persistCollectionsLocally(list, { fromServer = false, enqueueSync = false, writeOnlyLocal = false, broadcastEvents = [] } = {}) {
            const cleanList = (Array.isArray(list) ? list : []).map((c) =>
                this.normalizeRecord(c, fromServer ? 'synced' : 'pending')
            );
            this.categories = cleanList;
            if (window.ViasaApp) {
                window.ViasaApp.categoriasProveedores = cleanList;
            }
            this._writeLocalStorageMirrors(cleanList);

            const sync = window.ViasaCloudDataSync;
            const stores = ['provider_categories', 'categorias_proveedores'];

            if (writeOnlyLocal && window.ViasaStorage) {
                for (const st of stores) {
                    if (sync && typeof sync._origGuardarColeccion === 'function') {
                        await sync._origGuardarColeccion(st, cleanList, { fromRemoteSync: true });
                    } else {
                        await window.ViasaStorage.guardarColeccion(st, cleanList, { fromRemoteSync: true });
                    }
                }
                return;
            }

            if (fromServer && sync) {
                for (const st of stores) {
                    if (typeof sync._guardarColeccionSilenciosoLocal === 'function') {
                        await sync._guardarColeccionSilenciosoLocal(st, cleanList);
                    } else if (window.ViasaStorage) {
                        await window.ViasaStorage.guardarColeccion(st, cleanList, { fromRemoteSync: true });
                    }
                    if (typeof sync._actualizarHashLocal === 'function') {
                        sync._actualizarHashLocal(st, cleanList);
                    }
                }
                if (sync.bcChannel && Array.isArray(broadcastEvents) && broadcastEvents.length > 0) {
                    try {
                        sync.bcChannel.postMessage({
                            type: 'SYNC_UPDATE',
                            sourceDeviceId: sync.nodeId,
                            events: broadcastEvents
                        });
                    } catch (_) {}
                }
            } else if (enqueueSync && window.ViasaStorage) {
                for (const st of stores) {
                    await window.ViasaStorage.guardarColeccion(st, cleanList, { pruneMissing: true });
                }
            } else if (window.ViasaStorage) {
                for (const st of stores) {
                    await window.ViasaStorage.guardarColeccion(st, cleanList, { fromRemoteSync: true });
                }
            }
        }

        async loadCategories({ preferServer = true } = {}) {
            let list = [];
            if (window.ViasaStorage) {
                try {
                    const primary = await window.ViasaStorage.obtenerColeccion('provider_categories');
                    if (Array.isArray(primary) && primary.length > 0) {
                        list = primary;
                    } else {
                        const legacy = await window.ViasaStorage.obtenerColeccion('categorias_proveedores');
                        if (Array.isArray(legacy) && legacy.length > 0) {
                            list = legacy;
                        }
                    }
                } catch (_) {}
            }

            if (list.length === 0) {
                try {
                    const raw = localStorage.getItem(STORAGE_KEY_PRIMARY) || localStorage.getItem(STORAGE_KEY_LEGACY);
                    const parsed = raw ? JSON.parse(raw) : [];
                    if (Array.isArray(parsed) && parsed.length > 0) {
                        list = parsed;
                    }
                } catch (_) {}
            }

            let loadedFromServer = false;
            const sync = window.ViasaCloudDataSync;
            const hasPendingOutbox = Boolean(sync && Array.isArray(sync.outbox) && sync.outbox.length > 0);
            if (preferServer && !hasPendingOutbox) {
                const apiRes = await this._apiRequest('GET', '');
                if (apiRes.supported && apiRes.ok && apiRes.data && Array.isArray(apiRes.data.categories)) {
                    list = apiRes.data.categories;
                    loadedFromServer = true;
                }
            }

            if (list.length === 0) {
                const nowIso = new Date().toISOString();
                list = DEFAULT_CATEGORIES.map((c) =>
                    this.normalizeRecord({ ...c, created_at: nowIso, updated_at: nowIso, sync_status: 'local' }, 'local')
                );
            } else {
                list = list.map((c) => this.normalizeRecord(c, 'local')).filter((c) => c.name);
            }

            // Conservar cualquier categoría custom asignada previamente a algún proveedor
            const existingNames = new Set(list.map((c) => c.name.toLowerCase()));
            const appProvs = (window.ViasaApp && Array.isArray(window.ViasaApp.proveedores)) ? window.ViasaApp.proveedores : [];
            let addedLegacyProviderCat = false;
            appProvs.forEach((prv, idx) => {
                const catName = normalizeName(prv && prv.categoria);
                if (catName && !existingNames.has(catName.toLowerCase())) {
                    existingNames.add(catName.toLowerCase());
                    const slug = catName.slice(0, 6).replace(/[^A-Za-z0-9]/g, '').toUpperCase() || 'CAT';
                    list.push(this.normalizeRecord({
                        id: `PRVCAT-LEG-${idx + 1}-${slug}`,
                        name: catName,
                        icono: '🏷️',
                        sync_status: 'local'
                    }, 'local'));
                    addedLegacyProviderCat = true;
                }
            });

            this.categories = list;
            if (window.ViasaApp) {
                window.ViasaApp.categoriasProveedores = list;
            }
            this._writeLocalStorageMirrors(list);

            if ((loadedFromServer || addedLegacyProviderCat) && window.ViasaStorage) {
                await this._persistCollectionsLocally(list, {
                    fromServer: loadedFromServer && !addedLegacyProviderCat
                });
            }

            this.renderSelect();
            return list;
        }

        findByName(name) {
            const key = normalizeName(name).toLowerCase();
            if (!key) return null;
            return this.categories.find((c) => normalizeName(c.name ?? c.nombre).toLowerCase() === key) || null;
        }

        findById(id) {
            if (!id) return null;
            return this.categories.find((c) => String(c.id) === String(id)) || null;
        }

        getSelectedCategory() {
            const select = document.getElementById('prv-categoria');
            if (!select) return null;
            const selectedOpt = select.selectedOptions && select.selectedOptions[0];
            const catId = selectedOpt && selectedOpt.dataset ? (selectedOpt.dataset.catId || '') : '';
            if (catId) {
                const byId = this.findById(catId);
                if (byId) return byId;
            }
            return this.findByName(select.value);
        }

        renderSelect(preferredValue = null, { fromRemote = false } = {}) {
            const select = document.getElementById('prv-categoria');
            if (!select) return;

            const prevValue = normalizeName(select.value);
            const prevOpt = select.selectedOptions && select.selectedOptions[0];
            const prevCatId = prevOpt && prevOpt.dataset ? (prevOpt.dataset.catId || '') : '';

            const optionsHtml = [
                '<option value="">-- Seleccionar categoría --</option>',
                ...this.categories.map((cat) => {
                    const name = normalizeName(cat.name ?? cat.nombre);
                    const safeName = escapeHtml(name);
                    const safeId = escapeHtml(cat.id);
                    const icon = cat.icono ? `${escapeHtml(cat.icono)} ` : '';
                    return `<option value="${safeName}" data-cat-id="${safeId}">${icon}${safeName}</option>`;
                })
            ].join('');

            select.innerHTML = optionsHtml;

            let targetValue = '';
            if (preferredValue !== null && preferredValue !== undefined) {
                targetValue = normalizeName(preferredValue);
            } else if (prevValue) {
                const byName = this.findByName(prevValue);
                if (byName) {
                    targetValue = byName.name;
                } else if (fromRemote && prevCatId) {
                    const byId = this.findById(prevCatId);
                    targetValue = byId ? byId.name : '';
                }
            }

            if (targetValue) {
                const exact = this.findByName(targetValue);
                select.value = exact ? exact.name : '';
            } else {
                select.value = '';
            }

            this.updateButtonsState();
        }

        updateButtonsState() {
            const select = document.getElementById('prv-categoria');
            const btnEdit = document.getElementById('btn-prv-cat-edit');
            const btnDel = document.getElementById('btn-prv-cat-del');
            const selectedName = select ? normalizeName(select.value) : '';
            const hasSelection = Boolean(selectedName);

            const selectedObj = hasSelection ? this.findByName(selectedName) : null;
            this.currentCategoryId = selectedObj ? selectedObj.id : null;

            if (btnEdit) btnEdit.disabled = !hasSelection;
            if (btnDel) btnDel.disabled = !hasSelection;
        }

        async syncFromRemote(storeName = 'provider_categories') {
            if (window.ViasaStorage) {
                try {
                    const latestPrimary = await window.ViasaStorage.obtenerColeccion('provider_categories');
                    const latestLegacy = await window.ViasaStorage.obtenerColeccion('categorias_proveedores');
                    const chosen = (Array.isArray(latestPrimary) && latestPrimary.length > 0)
                        ? latestPrimary
                        : (Array.isArray(latestLegacy) ? latestLegacy : []);
                    if (chosen.length > 0 || storeName === 'provider_categories' || storeName === 'categorias_proveedores') {
                        const clean = chosen.map((c) => this.normalizeRecord(c, 'synced')).filter((c) => c.name);
                        this.categories = clean;
                        if (window.ViasaApp) window.ViasaApp.categoriasProveedores = clean;
                        this._writeLocalStorageMirrors(clean);
                    }
                    const latestPrvs = await window.ViasaStorage.obtenerColeccion('proveedores');
                    if (Array.isArray(latestPrvs) && latestPrvs.length > 0 && window.ViasaApp) {
                        window.ViasaApp.proveedores = latestPrvs;
                    }
                } catch (_) {}
            }

            this.renderSelect(null, { fromRemote: true });
            if (document.getElementById('proveedores-content') && window.ViasaApp && typeof window.ViasaApp.renderProveedores === 'function') {
                window.ViasaApp.renderProveedores();
            }
        }

        _showModalElement(modal) {
            if (modal) {
                modal.classList.add('active');
            }
        }

        closeModal() {
            const modal = document.getElementById('modal-prv-categoria-crud');
            if (modal) modal.classList.remove('active');
        }

        async openAddCategoryModal() {
            if (this.categories.length === 0) {
                await this.loadCategories({ preferServer: true });
            }
            const modal = document.getElementById('modal-prv-categoria-crud');
            const titleEl = document.getElementById('prv-cat-modal-title');
            const modeInput = document.getElementById('prv-cat-crud-mode');
            const idInput = document.getElementById('prv-cat-crud-id');
            const formFields = document.getElementById('prv-cat-form-fields');
            const nameInput = document.getElementById('prv-cat-crud-nombre');
            const crudError = document.getElementById('prv-cat-crud-error');
            const delPanel = document.getElementById('prv-cat-delete-panel');
            const delError = document.getElementById('prv-cat-delete-error');
            const btnSave = document.getElementById('btn-prv-cat-crud-save');
            const btnSaveLabel = document.getElementById('btn-prv-cat-save-label');
            const btnConfirmDel = document.getElementById('btn-prv-cat-confirm-delete');
            if (!modal) return;

            if (crudError) { crudError.style.display = 'none'; crudError.textContent = ''; }
            if (delError) { delError.style.display = 'none'; delError.textContent = ''; }
            if (modeInput) modeInput.value = 'agregar';
            if (idInput) idInput.value = '';
            if (titleEl) titleEl.textContent = '➕ Nueva Categoría de Proveedores';
            if (formFields) formFields.style.display = 'block';
            if (delPanel) delPanel.style.display = 'none';
            if (btnSave) { btnSave.style.display = 'inline-flex'; btnSave.disabled = false; }
            if (btnSaveLabel) btnSaveLabel.textContent = 'Guardar Categoría';
            if (btnConfirmDel) btnConfirmDel.style.display = 'none';
            if (nameInput) {
                nameInput.value = '';
                nameInput.placeholder = 'Ej: Lácteos, Harinas, Empaques...';
                nameInput.disabled = false;
            }

            this._showModalElement(modal);
            setTimeout(() => { if (nameInput) nameInput.focus(); }, 40);
        }

        async openModifyCategoryModal() {
            if (this.categories.length === 0) {
                await this.loadCategories({ preferServer: true });
            }
            const selected = this.getSelectedCategory();
            if (!selected) {
                showToast('Seleccione primero una categoría en el listado para modificar.', 'warning');
                this.updateButtonsState();
                return;
            }
            this.currentCategoryId = selected.id;

            const modal = document.getElementById('modal-prv-categoria-crud');
            const titleEl = document.getElementById('prv-cat-modal-title');
            const modeInput = document.getElementById('prv-cat-crud-mode');
            const idInput = document.getElementById('prv-cat-crud-id');
            const formFields = document.getElementById('prv-cat-form-fields');
            const nameInput = document.getElementById('prv-cat-crud-nombre');
            const crudError = document.getElementById('prv-cat-crud-error');
            const delPanel = document.getElementById('prv-cat-delete-panel');
            const delError = document.getElementById('prv-cat-delete-error');
            const btnSave = document.getElementById('btn-prv-cat-crud-save');
            const btnSaveLabel = document.getElementById('btn-prv-cat-save-label');
            const btnConfirmDel = document.getElementById('btn-prv-cat-confirm-delete');
            if (!modal) return;

            if (crudError) { crudError.style.display = 'none'; crudError.textContent = ''; }
            if (delError) { delError.style.display = 'none'; delError.textContent = ''; }
            if (modeInput) modeInput.value = 'modificar';
            if (idInput) idInput.value = selected.id;
            if (titleEl) titleEl.textContent = '✏️ Modificar Categoría';
            if (formFields) formFields.style.display = 'block';
            if (delPanel) delPanel.style.display = 'none';
            if (btnSave) { btnSave.style.display = 'inline-flex'; btnSave.disabled = false; }
            if (btnSaveLabel) btnSaveLabel.textContent = 'Actualizar';
            if (btnConfirmDel) btnConfirmDel.style.display = 'none';
            if (nameInput) {
                nameInput.value = selected.name;
                nameInput.placeholder = 'Ej: Lácteos, Harinas, Empaques...';
                nameInput.disabled = false;
            }

            this._showModalElement(modal);
            setTimeout(() => {
                if (nameInput) {
                    nameInput.focus();
                    nameInput.select();
                }
            }, 40);
        }

        async openDeleteCategoryConfirm() {
            if (this.categories.length === 0) {
                await this.loadCategories({ preferServer: true });
            }
            const selected = this.getSelectedCategory();
            if (!selected) {
                showToast('Seleccione primero una categoría en el listado para eliminar.', 'warning');
                this.updateButtonsState();
                return;
            }
            this.currentCategoryId = selected.id;

            const modal = document.getElementById('modal-prv-categoria-crud');
            const titleEl = document.getElementById('prv-cat-modal-title');
            const modeInput = document.getElementById('prv-cat-crud-mode');
            const idInput = document.getElementById('prv-cat-crud-id');
            const formFields = document.getElementById('prv-cat-form-fields');
            const delPanel = document.getElementById('prv-cat-delete-panel');
            const delMsg = document.getElementById('prv-cat-delete-msg');
            const delError = document.getElementById('prv-cat-delete-error');
            const btnSave = document.getElementById('btn-prv-cat-crud-save');
            const btnConfirmDel = document.getElementById('btn-prv-cat-confirm-delete');
            if (!modal) return;

            if (delError) { delError.style.display = 'none'; delError.textContent = ''; }
            if (modeInput) modeInput.value = 'eliminar';
            if (idInput) idInput.value = selected.id;
            if (titleEl) titleEl.textContent = '⚠️ Eliminar Categoría';
            if (formFields) formFields.style.display = 'none';
            if (delPanel) delPanel.style.display = 'block';
            if (btnSave) btnSave.style.display = 'none';
            if (btnConfirmDel) {
                btnConfirmDel.style.display = 'inline-flex';
                btnConfirmDel.disabled = false;
            }
            if (delMsg) {
                delMsg.textContent = `¿Está seguro de eliminar la categoría '${selected.name}'? Esta acción no se puede deshacer y desasociará a los proveedores asignados.`;
            }

            this._showModalElement(modal);
        }

        async submitForm(e) {
            if (e) e.preventDefault();
            if (this._submitting) return;

            const mode = (document.getElementById('prv-cat-crud-mode') || {}).value || 'agregar';
            if (mode === 'eliminar') return;

            const catId = (document.getElementById('prv-cat-crud-id') || {}).value || this.currentCategoryId || '';
            const nameInput = document.getElementById('prv-cat-crud-nombre');
            const errorBox = document.getElementById('prv-cat-crud-error');
            const btnSave = document.getElementById('btn-prv-cat-crud-save');

            const showError = (msg) => {
                if (errorBox) {
                    errorBox.textContent = msg;
                    errorBox.style.display = 'block';
                }
                if (nameInput) nameInput.focus();
            };

            if (errorBox) { errorBox.style.display = 'none'; errorBox.textContent = ''; }

            const G = window.ViasaFormGuard || { EMPTY_RECORD_MSG: 'Ingresa al menos un dato para guardar el registro' };
            const cleanName = normalizeName(nameInput ? nameInput.value : '');
            if (mode === 'agregar' && !cleanName) {
                showError(G.EMPTY_RECORD_MSG);
                return;
            }
            if (cleanName.length > 80) {
                showError('El nombre de la categoría no debe exceder 80 caracteres.');
                return;
            }

            const nameKey = cleanName.toLowerCase();
            const nowIso = new Date().toISOString();
            const devId = getDeviceId();

            if (mode === 'agregar') {
                const duplicate = nameKey && this.categories.find(
                    (c) => normalizeName(c.name ?? c.nombre).toLowerCase() === nameKey
                );
                if (duplicate) {
                    showError(`Ya existe la categoría "${duplicate.name}".`);
                    return;
                }

                this._submitting = true;
                if (btnSave) btnSave.disabled = true;
                try {
                    const localId = `PRVCAT-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
                    const pendingCat = this.normalizeRecord({
                        id: localId,
                        name: cleanName,
                        nombre: cleanName,
                        icono: '🏷️',
                        activo: true,
                        created_at: nowIso,
                        updated_at: nowIso,
                        last_modified_at: nowIso,
                        device_id: devId,
                        sync_status: 'pending'
                    }, 'pending');

                    // 1. Marcar sync_status='pending' y guardar localmente al instante sin carrera de outbox
                    const optimisticList = [...this.categories, pendingCat];
                    await this._persistCollectionsLocally(optimisticList, { writeOnlyLocal: true });

                    // 2. Empujar al endpoint REST /api/v1/provider-categories para persistir y difundir WS
                    const apiRes = await this._apiRequest('POST', '', {
                        id: localId,
                        name: cleanName,
                        nombre: cleanName,
                        icono: '🏷️',
                        created_at: nowIso,
                        device_id: devId
                    });

                    if (apiRes.supported && !apiRes.ok) {
                        // Revertir optimista si servidor rechazó (ej. duplicado concurrente)
                        const reverted = optimisticList.filter((c) => String(c.id) !== String(localId));
                        await this._persistCollectionsLocally(reverted, { fromServer: true });
                        showError((apiRes.data && apiRes.data.error) || 'No se pudo crear la categoría.');
                        return;
                    }

                    let finalCat = pendingCat;
                    if (apiRes.supported && apiRes.ok && apiRes.data) {
                        finalCat = apiRes.data.category
                            ? this.normalizeRecord(apiRes.data.category, 'synced')
                            : { ...pendingCat, sync_status: 'synced' };
                        const serverList = Array.isArray(apiRes.data.categories)
                            ? apiRes.data.categories
                            : optimisticList.map((c) => (c.id === localId ? finalCat : c));
                        await this._persistCollectionsLocally(serverList, {
                            fromServer: true,
                            broadcastEvents: [
                                {
                                    store: 'provider_categories',
                                    op: 'upsert',
                                    recordId: finalCat.id,
                                    record: finalCat,
                                    last_modified_at: finalCat.updated_at || nowIso,
                                    device_id: devId
                                },
                                {
                                    store: 'categorias_proveedores',
                                    op: 'upsert',
                                    recordId: finalCat.id,
                                    record: finalCat,
                                    last_modified_at: finalCat.updated_at || nowIso,
                                    device_id: devId
                                }
                            ]
                        });
                    } else {
                        await this._persistCollectionsLocally(optimisticList, { enqueueSync: true });
                    }

                    this.renderSelect(finalCat.name);
                    if (document.getElementById('proveedores-content') && window.ViasaApp && typeof window.ViasaApp.renderProveedores === 'function') {
                        window.ViasaApp.renderProveedores();
                    }
                    this.closeModal();
                    if (window.ViasaAudio) window.ViasaAudio.playClick();
                    showToast(`✓ Categoría '${finalCat.name}' agregada con éxito`, 'success');
                } finally {
                    this._submitting = false;
                    if (btnSave) btnSave.disabled = false;
                }
                return;
            }

            if (mode === 'modificar') {
                const idx = this.categories.findIndex((c) => String(c.id) === String(catId));
                const current = idx >= 0 ? this.categories[idx] : null;
                if (!current) {
                    showError('No se encontró la categoría seleccionada para modificar.');
                    return;
                }

                const duplicate = nameKey && this.categories.find(
                    (c) => String(c.id) !== String(current.id) &&
                           normalizeName(c.name ?? c.nombre).toLowerCase() === nameKey
                );
                if (duplicate) {
                    showError(`Ya existe otra categoría con el nombre "${duplicate.name}".`);
                    return;
                }

                const oldName = normalizeName(current.name ?? current.nombre);
                this._submitting = true;
                if (btnSave) btnSave.disabled = true;
                try {
                    const pendingUpdated = this.normalizeRecord({
                        ...current,
                        name: cleanName,
                        nombre: cleanName,
                        updated_at: nowIso,
                        last_modified_at: nowIso,
                        device_id: devId,
                        sync_status: 'pending'
                    }, 'pending');

                    // 1. Guardar localmente con sync_status='pending' sin carrera de outbox
                    const optimisticList = [...this.categories];
                    optimisticList[idx] = pendingUpdated;
                    await this._persistCollectionsLocally(optimisticList, { writeOnlyLocal: true });

                    // 2. Enviar HTTP PUT a /api/v1/provider-categories/:id
                    const apiRes = await this._apiRequest('PUT', current.id, {
                        name: cleanName,
                        nombre: cleanName,
                        icono: current.icono || '🏷️',
                        device_id: devId
                    });

                    if (apiRes.supported && !apiRes.ok) {
                        const reverted = [...this.categories];
                        reverted[idx] = current;
                        await this._persistCollectionsLocally(reverted, { fromServer: true });
                        showError((apiRes.data && apiRes.data.error) || 'No se pudo actualizar la categoría.');
                        return;
                    }

                    let finalUpdated = pendingUpdated;
                    let finalList = optimisticList;
                    if (apiRes.supported && apiRes.ok && apiRes.data) {
                        finalUpdated = apiRes.data.category
                            ? this.normalizeRecord(apiRes.data.category, 'synced')
                            : { ...pendingUpdated, sync_status: 'synced' };
                        finalList = Array.isArray(apiRes.data.categories)
                            ? apiRes.data.categories
                            : optimisticList.map((c) => (String(c.id) === String(current.id) ? finalUpdated : c));
                    }

                    // Cascada en proveedores locales si cambió el nombre
                    const extraEvents = [];
                    if (oldName.toLowerCase() !== finalUpdated.name.toLowerCase() && window.ViasaApp && Array.isArray(window.ViasaApp.proveedores)) {
                        const affected = [];
                        window.ViasaApp.proveedores = window.ViasaApp.proveedores.map((prv) => {
                            if (prv && normalizeName(prv.categoria).toLowerCase() === oldName.toLowerCase()) {
                                const updPrv = {
                                    ...prv,
                                    categoria: finalUpdated.name,
                                    updated_at: nowIso,
                                    last_modified_at: nowIso,
                                    device_id: devId,
                                    sync_status: (apiRes.supported && apiRes.ok) ? 'synced' : 'pending'
                                };
                                affected.push(updPrv);
                                extraEvents.push({
                                    store: 'proveedores',
                                    op: 'upsert',
                                    recordId: updPrv.id,
                                    record: updPrv,
                                    last_modified_at: nowIso,
                                    device_id: devId
                                });
                                return updPrv;
                            }
                            return prv;
                        });
                        if (affected.length > 0 && window.ViasaStorage) {
                            const serverCascadedAll = Boolean(
                                apiRes.supported && apiRes.ok && apiRes.data &&
                                Number(apiRes.data.updatedProvidersCount || 0) >= affected.length
                            );
                            for (const p of affected) {
                                await window.ViasaStorage.guardarRegistro('proveedores', p, { fromRemoteSync: serverCascadedAll });
                            }
                            if (serverCascadedAll && window.ViasaCloudDataSync && typeof window.ViasaCloudDataSync._actualizarHashLocal === 'function') {
                                window.ViasaCloudDataSync._actualizarHashLocal('proveedores', window.ViasaApp.proveedores);
                            }
                        }
                        if (normalizeName(window.ViasaApp.filtroCategoriaPRV).toLowerCase() === oldName.toLowerCase()) {
                            window.ViasaApp.filtroCategoriaPRV = finalUpdated.name;
                        }
                    }

                    await this._persistCollectionsLocally(finalList, {
                        fromServer: Boolean(apiRes.supported && apiRes.ok),
                        enqueueSync: !Boolean(apiRes.supported && apiRes.ok),
                        broadcastEvents: [
                            {
                                store: 'provider_categories',
                                op: 'upsert',
                                recordId: finalUpdated.id,
                                record: finalUpdated,
                                last_modified_at: finalUpdated.updated_at || nowIso,
                                device_id: devId
                            },
                            {
                                store: 'categorias_proveedores',
                                op: 'upsert',
                                recordId: finalUpdated.id,
                                record: finalUpdated,
                                last_modified_at: finalUpdated.updated_at || nowIso,
                                device_id: devId
                            },
                            ...extraEvents
                        ]
                    });

                    this.renderSelect(finalUpdated.name);
                    if (document.getElementById('proveedores-content') && window.ViasaApp && typeof window.ViasaApp.renderProveedores === 'function') {
                        window.ViasaApp.renderProveedores();
                    }
                    this.closeModal();
                    if (window.ViasaAudio) window.ViasaAudio.playClick();
                    showToast('✓ Categoría actualizada con éxito', 'success');
                } finally {
                    this._submitting = false;
                    if (btnSave) btnSave.disabled = false;
                }
            }
        }

        async confirmDelete() {
            if (this._submitting) return;
            const catId = (document.getElementById('prv-cat-crud-id') || {}).value || this.currentCategoryId || '';
            const delError = document.getElementById('prv-cat-delete-error');
            const btnConfirmDel = document.getElementById('btn-prv-cat-confirm-delete');

            if (delError) { delError.style.display = 'none'; delError.textContent = ''; }

            const targetCat = this.findById(catId) || this.getSelectedCategory();
            if (!targetCat) {
                this.closeModal();
                return;
            }

            const nowIso = new Date().toISOString();
            const devId = getDeviceId();
            const oldName = normalizeName(targetCat.name ?? targetCat.nombre);
            const oldNameKey = oldName.toLowerCase();

            this._submitting = true;
            if (btnConfirmDel) btnConfirmDel.disabled = true;
            try {
                // 1. Marcar cambio local inmediatamente sin carrera de outbox
                const remainingLocal = this.categories.filter((c) => String(c.id) !== String(targetCat.id));
                await this._persistCollectionsLocally(remainingLocal, { writeOnlyLocal: true });

                // 2. Enviar HTTP DELETE /api/v1/provider-categories/:id
                const apiRes = await this._apiRequest('DELETE', targetCat.id);
                if (apiRes.supported && !apiRes.ok && apiRes.status !== 404) {
                    await this._persistCollectionsLocally([...remainingLocal, targetCat], { fromServer: true });
                    if (delError) {
                        delError.textContent = (apiRes.data && apiRes.data.error) || 'No se pudo eliminar la categoría en el servidor.';
                        delError.style.display = 'block';
                    }
                    return;
                }

                // Desasociar proveedores locales asignados a esta categoría
                const extraEvents = [];
                if (window.ViasaApp && Array.isArray(window.ViasaApp.proveedores)) {
                    const affected = [];
                    window.ViasaApp.proveedores = window.ViasaApp.proveedores.map((prv) => {
                        if (prv && normalizeName(prv.categoria).toLowerCase() === oldNameKey) {
                            const updPrv = {
                                ...prv,
                                categoria: '',
                                updated_at: nowIso,
                                last_modified_at: nowIso,
                                device_id: devId,
                                sync_status: (apiRes.supported && apiRes.ok) ? 'synced' : 'pending'
                            };
                            affected.push(updPrv);
                            extraEvents.push({
                                store: 'proveedores',
                                op: 'upsert',
                                recordId: updPrv.id,
                                record: updPrv,
                                last_modified_at: nowIso,
                                device_id: devId
                            });
                            return updPrv;
                        }
                        return prv;
                    });
                    if (affected.length > 0 && window.ViasaStorage) {
                        const serverDisassociatedAll = Boolean(
                            apiRes.supported && apiRes.ok && apiRes.data &&
                            Number(apiRes.data.disassociatedProvidersCount || 0) >= affected.length
                        );
                        for (const p of affected) {
                            await window.ViasaStorage.guardarRegistro('proveedores', p, { fromRemoteSync: serverDisassociatedAll });
                        }
                        if (serverDisassociatedAll && window.ViasaCloudDataSync && typeof window.ViasaCloudDataSync._actualizarHashLocal === 'function') {
                            window.ViasaCloudDataSync._actualizarHashLocal('proveedores', window.ViasaApp.proveedores);
                        }
                    }
                    if (normalizeName(window.ViasaApp.filtroCategoriaPRV).toLowerCase() === oldNameKey) {
                        window.ViasaApp.filtroCategoriaPRV = 'todas';
                    }
                }

                const finalList = (apiRes.supported && apiRes.ok && apiRes.data && Array.isArray(apiRes.data.categories))
                    ? apiRes.data.categories
                    : remainingLocal;

                const syncedRemote = Boolean(apiRes.supported && (apiRes.ok || apiRes.status === 404));
                await this._persistCollectionsLocally(finalList, {
                    fromServer: syncedRemote,
                    enqueueSync: !syncedRemote,
                    broadcastEvents: [
                        {
                            store: 'provider_categories',
                            op: 'delete',
                            recordId: targetCat.id,
                            last_modified_at: nowIso,
                            device_id: devId
                        },
                        {
                            store: 'categorias_proveedores',
                            op: 'delete',
                            recordId: targetCat.id,
                            last_modified_at: nowIso,
                            device_id: devId
                        },
                        ...extraEvents
                    ]
                });

                this.renderSelect('');
                if (document.getElementById('proveedores-content') && window.ViasaApp && typeof window.ViasaApp.renderProveedores === 'function') {
                    window.ViasaApp.renderProveedores();
                }
                this.closeModal();
                if (window.ViasaAudio) window.ViasaAudio.playClick();
                showToast('✓ Categoría eliminada con éxito', 'success');
            } finally {
                this._submitting = false;
                if (btnConfirmDel) btnConfirmDel.disabled = false;
            }
        }

        attachToViasaApp() {
            if (!window.ViasaApp || window.ViasaApp.__prvCatEngineAttached) return;
            window.ViasaApp.__prvCatEngineAttached = true;
            window.ViasaApp.openAddCategoryModal = () => this.openAddCategoryModal();
            window.ViasaApp.openModifyCategoryModal = () => this.openModifyCategoryModal();
            window.ViasaApp.openDeleteCategoryConfirm = () => this.openDeleteCategoryConfirm();
            window.ViasaApp.cargarCategoriasProveedores = (opts) => this.loadCategories(opts);
            window.ViasaApp.renderSelectCategoriasProveedor = (v, opts) => this.renderSelect(v, opts);
            window.ViasaApp.actualizarEstadoBotonesCategoriaPRV = () => this.updateButtonsState();
            window.ViasaApp.sincronizarUICategoriasProveedores = (opts) => this.syncFromRemote(opts && opts.storeName);
            window.ViasaApp.cerrarModalCategoriaProveedor = () => this.closeModal();
            window.ViasaApp.guardarCategoriaProveedor = (ev) => this.submitForm(ev);
            window.ViasaApp.confirmarEliminarCategoriaProveedor = () => this.confirmDelete();
            window.ViasaApp.abrirModalCategoriaProveedor = (modo) => {
                if (modo === 'modificar') return this.openModifyCategoryModal();
                if (modo === 'eliminar') return this.openDeleteCategoryConfirm();
                return this.openAddCategoryModal();
            };
        }

        bindDOM() {
            this.attachToViasaApp();
            if (this._boundDom) return;
            const select = document.getElementById('prv-categoria');
            const subModal = document.getElementById('modal-prv-categoria-crud');
            if (!select || !subModal) return;
            this._boundDom = true;

            select.addEventListener('change', () => this.updateButtonsState());
            subModal.addEventListener('click', (ev) => {
                if (ev.target === subModal) {
                    this.closeModal();
                }
            });

            document.addEventListener('keydown', (ev) => {
                if (ev.key === 'Escape' || ev.keyCode === 27) {
                    const modal = document.getElementById('modal-prv-categoria-crud');
                    if (modal && modal.classList.contains('active')) {
                        ev.preventDefault();
                        ev.stopPropagation();
                        this.closeModal();
                    }
                }
            }, true);

            this.loadCategories({ preferServer: true }).catch(() => {});
        }
    }

    const engine = new ProviderCategoriesEngine();
    window.ViasaProviderCategoriesEngine = engine;

    // Handlers globales exactos enlazados a los 3 botones CRUD y sub-modal
    window.openAddCategoryModal = () => engine.openAddCategoryModal();
    window.openModifyCategoryModal = () => engine.openModifyCategoryModal();
    window.openDeleteCategoryConfirm = () => engine.openDeleteCategoryConfirm();
    window.closeProviderCategoryModal = () => engine.closeModal();
    window.submitProviderCategoryForm = (ev) => engine.submitForm(ev);
    window.confirmDeleteProviderCategory = () => engine.confirmDelete();

    // Enlazar inmediatamente con ViasaApp (ya cargado antes en index.html) y en DOMContentLoaded
    engine.attachToViasaApp();
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => engine.bindDOM());
    } else {
        engine.bindDOM();
    }
})(window, document);
