/**
 * ============================================================================
 * VIASA SYSTEM — GESTOR DE DATOS Y MÉTODOS DE PAGO DEL CLIENTE (CRM)
 * Modalidades:
 *  1) pago_movil           -> Pago Móvil
 *  2) transferencia        -> Transferencia Bancaria (20 dígitos)
 *  3) intercambio_factura  -> Intercambio de Factura
 *  4) especias_productos   -> En Especias o Productos
 * Persistencia: IndexedDB (client_payment_methods + clientes), LocalStorage,
 * API REST (/api/v1/clients/:id/payment-methods) y WebSocket en tiempo real.
 * ============================================================================
 */
(function (global) {
    'use strict';

    const STORE_METHODS = 'client_payment_methods';
    const STORE_CLIENTS = 'clientes';
    const LS_KEY = 'viasa_client_payment_methods_v1';

    const VENEZUELAN_BANKS = [
        { value: 'BNC', label: 'BNC — Banco Nacional de Crédito (0191)', aliases: ['bnc', '0191', 'nacional de credito', 'nacional de crédito'] },
        { value: 'Banesco', label: 'Banesco Banco Universal (0134)', aliases: ['banesco', '0134'] },
        { value: 'Banco de Venezuela', label: 'Banco de Venezuela (0102)', aliases: ['venezuela', 'bdv', 'banco de venezuela', '0102'] },
        { value: 'Mercantil', label: 'Banco Mercantil (0105)', aliases: ['mercantil', '0105'] },
        { value: 'BBVA Provincial', label: 'BBVA Provincial (0108)', aliases: ['provincial', 'bbva', '0108'] },
        { value: 'Bancamiga', label: 'Bancamiga Banco Universal (0172)', aliases: ['bancamiga', '0172'] },
        { value: 'Banco del Tesoro', label: 'Banco del Tesoro (0163)', aliases: ['tesoro', 'banco del tesoro', '0163'] },
        { value: 'Banco Bicentenario', label: 'Banco Bicentenario (0175)', aliases: ['bicentenario', '0175'] },
        { value: 'Sofitasa', label: 'Banco Sofitasa (0137)', aliases: ['sofitasa', '0137'] },
        { value: 'Bancaribe', label: 'Bancaribe (0114)', aliases: ['bancaribe', '0114'] },
        { value: 'Exterior', label: 'Banco Exterior (0115)', aliases: ['exterior', '0115'] },
        { value: 'Banco Plaza', label: 'Banco Plaza (0138)', aliases: ['plaza', 'banco plaza', '0138'] },
        { value: 'Banco Caroní', label: 'Banco Caroní (0128)', aliases: ['caroni', 'caroní', '0128'] },
        { value: 'Banco Activo', label: 'Banco Activo (0171)', aliases: ['activo', '0171'] },
        { value: 'Banplus', label: 'Banplus (0174)', aliases: ['banplus', '0174'] },
        { value: 'BFC', label: 'BFC Banco Fondo Común (0151)', aliases: ['bfc', 'fondo comun', 'fondo común', '0151'] },
        { value: '100% Banco', label: '100% Banco (0156)', aliases: ['100% banco', '0156'] },
        { value: 'Mi Banco', label: 'Mi Banco (0169)', aliases: ['mi banco', '0169'] },
        { value: 'Banfanb', label: 'BANFANB (0177)', aliases: ['banfanb', '0177'] }
    ];

    const PAYMENT_TYPES = {
        pago_movil: {
            label: 'Pago Móvil',
            badge: 'Pago Móvil',
            icon: 'fa-solid fa-mobile-screen-button',
            saveLabel: '💾 Guardar Pago Móvil'
        },
        transferencia: {
            label: 'Transferencia Bancaria',
            badge: 'Transferencia Bancaria',
            icon: 'fa-solid fa-building-columns',
            saveLabel: '💾 Guardar Transferencia'
        },
        intercambio_factura: {
            label: 'Intercambio de Factura',
            badge: 'Intercambio de Factura',
            icon: 'fa-solid fa-file-invoice-dollar',
            saveLabel: '💾 Guardar Intercambio de Factura'
        },
        especias_productos: {
            label: 'En Especias o Productos',
            badge: 'Especias / Productos',
            icon: 'fa-solid fa-boxes-stacked',
            saveLabel: '💾 Guardar Pago en Especias'
        }
    };

    const state = {
        initialized: false,
        clientId: '',
        methods: [],
        selectedId: '',
        isSyncingRemote: false,
        pendingPersistCount: 0,
        persistQueue: Promise.resolve()
    };

    function escapeHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function normalizeText(str) {
        return String(str || '').trim().replace(/\s+/g, ' ');
    }

    function matchBankValue(rawBank) {
        const raw = normalizeText(rawBank);
        if (!raw) return VENEZUELAN_BANKS[0].value;
        const lower = raw.toLowerCase();
        for (const bank of VENEZUELAN_BANKS) {
            if (bank.value.toLowerCase() === lower || bank.label.toLowerCase() === lower) {
                return bank.value;
            }
            if (bank.aliases.some(alias => lower.includes(alias))) {
                return bank.value;
            }
        }
        return raw;
    }

    function formatPhoneVE(rawPhone) {
        const digits = String(rawPhone || '').replace(/\D/g, '');
        if (/^04\d{9}$/.test(digits)) {
            return `${digits.slice(0, 4)}-${digits.slice(4)}`;
        }
        if (/^4\d{9}$/.test(digits)) {
            return `0${digits.slice(0, 3)}-${digits.slice(3)}`;
        }
        return normalizeText(rawPhone);
    }

    function isValidPhoneVE(phone) {
        return /^04\d{2}-\d{7}$/.test(phone);
    }

    function normalizeDocParts(prefixRaw, numRaw) {
        const prefix = ['V', 'E', 'J', 'G'].includes(String(prefixRaw || '').toUpperCase())
            ? String(prefixRaw).toUpperCase()
            : 'V';
        let num = String(numRaw || '').trim().toUpperCase().replace(/^[VEJG][-\s]?/, '');
        num = num.replace(/\s+/g, '');
        return {
            prefix,
            num,
            full: num ? `${prefix}-${num}` : ''
        };
    }

    function splitDocString(rawDoc, defaultPrefix = 'V') {
        const txt = String(rawDoc || '').trim().toUpperCase();
        const match = txt.match(/^([VEJG])[-\s]?(.*)$/);
        if (match) {
            return { prefix: match[1], num: (match[2] || '').trim() };
        }
        return { prefix: defaultPrefix, num: txt };
    }

    function getDeviceId() {
        if (global.ViasaCloudDataSync && global.ViasaCloudDataSync.nodeId) {
            return global.ViasaCloudDataSync.nodeId;
        }
        if (global.ViasaStorage && typeof global.ViasaStorage.getDeviceId === 'function') {
            return global.ViasaStorage.getDeviceId();
        }
        return 'WEB-NODE';
    }

    function showToast(msg, isError = false) {
        if (global.ViasaApp && typeof global.ViasaApp.mostrarToast === 'function') {
            global.ViasaApp.mostrarToast(msg, isError ? 'error' : 'success');
            return;
        }
        if (global.ViasaCloudDataSync && typeof global.ViasaCloudDataSync.mostrarNotificacion === 'function') {
            global.ViasaCloudDataSync.mostrarNotificacion(msg, isError ? 'warning' : 'success');
            return;
        }
        let el = document.getElementById('viasa-cli-pay-toast');
        if (!el) {
            el = document.createElement('div');
            el.id = 'viasa-cli-pay-toast';
            el.style.cssText = [
                'position: fixed',
                'bottom: 24px',
                'right: 24px',
                'z-index: 25000',
                'padding: 12px 18px',
                'border-radius: 8px',
                'font-size: 13px',
                'font-weight: 700',
                'box-shadow: 0 8px 24px rgba(15, 23, 42, 0.25)',
                'transition: opacity 0.2s ease',
                'pointer-events: none'
            ].join(';');
            document.body.appendChild(el);
        }
        el.style.background = isError ? '#991B1B' : '#0F2537';
        el.style.color = '#FFFFFF';
        el.style.border = isError ? '1px solid #FCA5A5' : '1px solid #38BDF8';
        el.textContent = msg;
        el.style.opacity = '1';
        clearTimeout(el._timer);
        el._timer = setTimeout(() => {
            el.style.opacity = '0';
        }, 3200);
    }

    function buildMethodSummary(type, details = {}) {
        const d = details || {};
        if (type === 'pago_movil') {
            const doc = d.documento || (d.docTipo && d.docNum ? `${d.docTipo}-${d.docNum}` : '');
            return [d.banco, d.telefono, doc, d.titular, d.observaciones].filter(Boolean).join(' • ') || 'Pago Móvil (Por completar)';
        }
        if (type === 'transferencia') {
            const cta = d.cuenta || d.numeroCuenta || '';
            const ctaShort = cta.length >= 8 ? `${cta.slice(0, 4)}...${cta.slice(-4)}` : cta;
            const doc = d.documento || (d.docTipo && d.docNum ? `${d.docTipo}-${d.docNum}` : '');
            return [d.banco, d.tipoCuenta, ctaShort, d.titular, doc, d.email].filter(Boolean).join(' • ') || 'Transferencia Bancaria (Por completar)';
        }
        if (type === 'intercambio_factura') {
            return [
                d.tipoIntercambio,
                d.razonRif || d.razonSocialRif,
                d.porcentaje || d.porcentajeCompensacion,
                d.plazoDias !== undefined ? `${d.plazoDias} días` : '',
                d.detalles
            ].filter(Boolean).join(' • ') || 'Intercambio de Factura (Por completar)';
        }
        if (type === 'especias_productos') {
            return [
                d.productos,
                d.valoracion || d.referenciaValoracion,
                d.frecuencia,
                d.responsable,
                d.detalles
            ].filter(Boolean).join(' • ') || 'Pago en Especias (Por completar)';
        }
        return normalizeText(d.summary || 'Método de Pago');
    }

    function normalizeMethodRecord(raw, clientId = '') {
        if (!raw || typeof raw !== 'object') return null;
        const type = PAYMENT_TYPES[raw.type] ? raw.type : 'pago_movil';
        const details = (raw.details && typeof raw.details === 'object') ? { ...raw.details } : {};
        const id = String(raw.id || `CPAY-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
        const summary = normalizeText(raw.summary || '') || buildMethodSummary(type, details);
        const now = new Date().toISOString();
        return {
            id,
            client_id: String(raw.client_id || clientId || ''),
            type,
            typeLabel: PAYMENT_TYPES[type].label,
            summary,
            details,
            sync_status: raw.sync_status || 'synced',
            device_id: raw.device_id || getDeviceId(),
            created_at: raw.created_at || now,
            updated_at: raw.updated_at || now
        };
    }

    function populateBankSelects() {
        const ids = ['cli-pay-pm-banco', 'cli-pay-tr-banco'];
        for (const id of ids) {
            const sel = document.getElementById(id);
            if (!sel) continue;
            const currentVal = sel.value;
            sel.innerHTML = '';
            const emptyOpt = document.createElement('option');
            emptyOpt.value = '';
            emptyOpt.textContent = '-- Seleccionar banco (Opcional) --';
            sel.appendChild(emptyOpt);
            for (const bank of VENEZUELAN_BANKS) {
                const opt = document.createElement('option');
                opt.value = bank.value;
                opt.textContent = bank.label;
                sel.appendChild(opt);
            }
            if (currentVal && VENEZUELAN_BANKS.some(b => b.value === currentVal)) {
                sel.value = currentVal;
            }
        }
    }

    function ensureBankOption(selectId, bankVal) {
        const sel = document.getElementById(selectId);
        if (!sel) return;
        const matched = matchBankValue(bankVal);
        const exists = Array.from(sel.options).some(o => o.value === matched);
        if (!exists && matched) {
            const opt = document.createElement('option');
            opt.value = matched;
            opt.textContent = matched;
            sel.appendChild(opt);
        }
        sel.value = matched || '';
    }

    function renderMethodsList() {
        const listEl = document.getElementById('cli-pay-methods-list');
        const badgeEl = document.getElementById('cli-pay-count-badge');
        const btnEdit = document.getElementById('btn-cli-pay-edit');
        const btnDel = document.getElementById('btn-cli-pay-del');
        if (!listEl) return;

        if (badgeEl) {
            badgeEl.textContent = state.methods.length === 1
                ? '1 registrado'
                : `${state.methods.length} registrados`;
        }

        if (state.selectedId && !state.methods.some(m => m.id === state.selectedId)) {
            state.selectedId = '';
        }

        if (btnEdit) btnEdit.disabled = !state.selectedId;
        if (btnDel) btnDel.disabled = !state.selectedId;

        if (!state.methods.length) {
            listEl.innerHTML = `
                <div class="cli-pay-empty">
                    <i class="fa-regular fa-credit-card" aria-hidden="true"></i>
                    <span>No hay modalidades de pago configuradas. Seleccione una modalidad arriba y presione <strong>+ Agregar</strong>.</span>
                </div>
            `;
            return;
        }

        listEl.innerHTML = state.methods.map(m => {
            const meta = PAYMENT_TYPES[m.type] || PAYMENT_TYPES.pago_movil;
            const selectedClass = m.id === state.selectedId ? ' is-selected' : '';
            const safeSummary = escapeHtml(m.summary || buildMethodSummary(m.type, m.details));
            return `
                <button type="button"
                        class="cli-pay-item-card${selectedClass}"
                        data-cli-pay-id="${escapeHtml(m.id)}"
                        data-cli-pay-type="${escapeHtml(m.type)}"
                        onclick="window.ViasaClientPaymentMethodsEngine.selectMethod('${escapeHtml(m.id)}')"
                        aria-pressed="${m.id === state.selectedId ? 'true' : 'false'}">
                    <span class="cli-pay-item-badge">
                        <i class="${meta.icon}" aria-hidden="true" style="margin-right: 5px;"></i>${escapeHtml(meta.badge)}
                    </span>
                    <span class="cli-pay-item-summary">${safeSummary}</span>
                </button>
            `;
        }).join('');
    }

    function selectMethod(methodId) {
        const idStr = String(methodId || '');
        state.selectedId = (state.selectedId === idStr) ? '' : idStr;
        const selected = state.methods.find(m => m.id === state.selectedId);
        if (selected) {
            const typeSel = document.getElementById('cli-pay-type-select');
            if (typeSel && PAYMENT_TYPES[selected.type]) {
                typeSel.value = selected.type;
            }
        }
        renderMethodsList();
    }

    function showModalError(msg) {
        const errEl = document.getElementById('cli-pay-modal-error');
        if (!errEl) return;
        if (!msg) {
            errEl.textContent = '';
            errEl.style.display = 'none';
            return;
        }
        errEl.textContent = `⚠️ ${msg}`;
        errEl.style.display = 'block';
    }

    function switchModalPanel(type) {
        const types = Object.keys(PAYMENT_TYPES);
        for (const t of types) {
            const panel = document.getElementById(`cli-pay-panel-${t}`);
            if (panel) {
                panel.style.display = (t === type) ? 'flex' : 'none';
            }
        }
    }

    function clearAndPopulateModalFields(type, methodObj = null) {
        populateBankSelects();
        showModalError('');
        const details = (methodObj && methodObj.details) ? methodObj.details : {};
        const cliNombre = document.getElementById('cli-nombre')?.value.trim() || '';
        const cliDoc = document.getElementById('cli-documento')?.value.trim() || '';
        const cliEmail = document.getElementById('cli-email')?.value.trim() || '';
        const cliTel = document.getElementById('cli-telefono')?.value.trim() || '';

        if (type === 'pago_movil') {
            ensureBankOption('cli-pay-pm-banco', details.banco || '');
            document.getElementById('cli-pay-pm-telefono').value = details.telefono || (!methodObj && cliTel ? formatPhoneVE(cliTel) : '');
            const docSplit = details.docNum
                ? { prefix: details.docTipo || 'V', num: details.docNum }
                : splitDocString(details.documento || (!methodObj ? cliDoc : ''), 'V');
            document.getElementById('cli-pay-pm-doc-tipo').value = ['V', 'E', 'J', 'G'].includes(docSplit.prefix) ? docSplit.prefix : 'V';
            document.getElementById('cli-pay-pm-doc-num').value = docSplit.num || '';
            document.getElementById('cli-pay-pm-titular').value = details.titular || (!methodObj ? cliNombre : '');
            document.getElementById('cli-pay-pm-obs').value = details.observaciones || '';
        } else if (type === 'transferencia') {
            ensureBankOption('cli-pay-tr-banco', details.banco || '');
            document.getElementById('cli-pay-tr-tipo').value = details.tipoCuenta || 'Corriente';
            document.getElementById('cli-pay-tr-cuenta').value = details.cuenta || details.numeroCuenta || '';
            document.getElementById('cli-pay-tr-titular').value = details.titular || cliNombre;
            const docSplit = details.docNum
                ? { prefix: details.docTipo || 'J', num: details.docNum }
                : splitDocString(details.documento || cliDoc, 'J');
            document.getElementById('cli-pay-tr-doc-tipo').value = ['V', 'E', 'J', 'G'].includes(docSplit.prefix) ? docSplit.prefix : 'J';
            document.getElementById('cli-pay-tr-doc-num').value = docSplit.num || '';
            document.getElementById('cli-pay-tr-email').value = details.email || (!methodObj ? cliEmail : '');
        } else if (type === 'intercambio_factura') {
            document.getElementById('cli-pay-if-tipo').value = details.tipoIntercambio || 'Cruce Total 100%';
            let defaultRazonRif = details.razonRif || details.razonSocialRif || '';
            if (!methodObj && !defaultRazonRif) {
                defaultRazonRif = [cliNombre, cliDoc].filter(Boolean).join(' / ');
            }
            document.getElementById('cli-pay-if-razon-rif').value = defaultRazonRif;
            document.getElementById('cli-pay-if-porcentaje').value = details.porcentaje || details.porcentajeCompensacion || '100%';
            document.getElementById('cli-pay-if-plazo').value = details.plazoDias !== undefined ? details.plazoDias : 15;
            document.getElementById('cli-pay-if-detalles').value = details.detalles || '';
        } else if (type === 'especias_productos') {
            document.getElementById('cli-pay-ep-productos').value = details.productos || '';
            document.getElementById('cli-pay-ep-valoracion').value = details.valoracion || details.referenciaValoracion || 'Precio Mostrador';
            document.getElementById('cli-pay-ep-frecuencia').value = details.frecuencia || 'Semanal';
            document.getElementById('cli-pay-ep-responsable').value = details.responsable || (!methodObj ? (document.getElementById('cli-rep-nombre')?.value.trim() || cliNombre) : '');
            document.getElementById('cli-pay-ep-detalles').value = details.detalles || '';
        }
    }

    function openAddModal() {
        const modal = document.getElementById('modal-cli-payment-crud');
        if (!modal) return;
        const typeSelect = document.getElementById('cli-pay-type-select');
        const type = (typeSelect && PAYMENT_TYPES[typeSelect.value]) ? typeSelect.value : 'pago_movil';
        const meta = PAYMENT_TYPES[type];

        document.getElementById('cli-pay-modal-mode').value = 'add';
        document.getElementById('cli-pay-modal-id').value = '';
        document.getElementById('cli-pay-modal-type').value = type;
        document.getElementById('cli-pay-modal-icon').className = meta.icon;
        document.getElementById('cli-pay-modal-title').textContent = `Agregar ${meta.label}`;
        document.getElementById('btn-cli-pay-save-label').textContent = meta.saveLabel;

        switchModalPanel(type);
        clearAndPopulateModalFields(type, null);
        modal.classList.add('active');
    }

    function openEditModal() {
        if (!state.selectedId) {
            showToast('Seleccione un método de pago de la lista para modificar.', true);
            return;
        }
        const existing = state.methods.find(m => m.id === state.selectedId);
        if (!existing) return;

        const modal = document.getElementById('modal-cli-payment-crud');
        if (!modal) return;
        const type = PAYMENT_TYPES[existing.type] ? existing.type : 'pago_movil';
        const meta = PAYMENT_TYPES[type];

        document.getElementById('cli-pay-modal-mode').value = 'edit';
        document.getElementById('cli-pay-modal-id').value = existing.id;
        document.getElementById('cli-pay-modal-type').value = type;
        document.getElementById('cli-pay-modal-icon').className = meta.icon;
        document.getElementById('cli-pay-modal-title').textContent = `Modificar ${meta.label}`;
        document.getElementById('btn-cli-pay-save-label').textContent = meta.saveLabel;

        switchModalPanel(type);
        clearAndPopulateModalFields(type, existing);
        modal.classList.add('active');
    }

    function closeCrudModal() {
        const modal = document.getElementById('modal-cli-payment-crud');
        if (modal) modal.classList.remove('active');
        showModalError('');
    }

    function openDeleteModal() {
        if (!state.selectedId) {
            showToast('Seleccione un método de pago de la lista para eliminar.', true);
            return;
        }
        const existing = state.methods.find(m => m.id === state.selectedId);
        if (!existing) return;
        const modal = document.getElementById('modal-cli-payment-delete');
        if (!modal) return;
        const meta = PAYMENT_TYPES[existing.type] || PAYMENT_TYPES.pago_movil;
        document.getElementById('cli-pay-delete-id').value = existing.id;
        document.getElementById('cli-pay-delete-msg').textContent =
            `¿Desea eliminar este método de pago (${meta.label} - ${existing.summary})?`;
        modal.classList.add('active');
    }

    function closeDeleteModal() {
        const modal = document.getElementById('modal-cli-payment-delete');
        if (modal) modal.classList.remove('active');
    }

    function readAndValidateModalPayload() {
        const G = global.ViasaFormGuard || {
            EMPTY_RECORD_MSG: 'Ingresa al menos un dato para guardar el registro',
            safeNum: (v, d = 0) => (Number.isFinite(Number(v)) && v !== '' ? Number(v) : d),
            hasAnyValue: (...a) => a.some(x => String(x || '').trim() !== '')
        };
        const isEdit = (document.getElementById('cli-pay-modal-mode')?.value || '') === 'edit';
        const type = document.getElementById('cli-pay-modal-type').value;

        if (type === 'pago_movil') {
            const banco = normalizeText(document.getElementById('cli-pay-pm-banco').value);
            const rawTel = normalizeText(document.getElementById('cli-pay-pm-telefono').value);
            const telefono = rawTel ? formatPhoneVE(rawTel) : '';
            const docTipo = document.getElementById('cli-pay-pm-doc-tipo').value;
            const docRaw = normalizeText(document.getElementById('cli-pay-pm-doc-num').value);
            const docParts = docRaw ? normalizeDocParts(docTipo, docRaw) : { prefix: docTipo || 'V', num: '', full: '' };
            const titular = normalizeText(document.getElementById('cli-pay-pm-titular').value);
            const observaciones = normalizeText(document.getElementById('cli-pay-pm-obs').value);

            if (!isEdit && !G.hasAnyValue(banco, rawTel, docRaw, titular, observaciones)) {
                return { error: G.EMPTY_RECORD_MSG, focusId: 'cli-pay-pm-banco' };
            }
            if (telefono) document.getElementById('cli-pay-pm-telefono').value = telefono;
            const details = {
                banco,
                telefono,
                docTipo: docParts.prefix,
                docNum: docParts.num,
                documento: docParts.full,
                titular,
                observaciones
            };
            return { type, details, summary: buildMethodSummary(type, details) };
        }

        if (type === 'transferencia') {
            const banco = normalizeText(document.getElementById('cli-pay-tr-banco').value);
            const tipoCuenta = normalizeText(document.getElementById('cli-pay-tr-tipo').value) || '';
            const cuenta = String(document.getElementById('cli-pay-tr-cuenta').value || '').replace(/[\s-]/g, '');
            const titular = normalizeText(document.getElementById('cli-pay-tr-titular').value);
            const docTipo = document.getElementById('cli-pay-tr-doc-tipo').value;
            const docRaw = normalizeText(document.getElementById('cli-pay-tr-doc-num').value);
            const docParts = docRaw ? normalizeDocParts(docTipo, docRaw) : { prefix: docTipo || 'J', num: '', full: '' };
            const email = normalizeText(document.getElementById('cli-pay-tr-email').value);

            if (!isEdit && !G.hasAnyValue(banco, cuenta, titular, docRaw, email)) {
                return { error: G.EMPTY_RECORD_MSG, focusId: 'cli-pay-tr-banco' };
            }
            if (cuenta) document.getElementById('cli-pay-tr-cuenta').value = cuenta;
            const details = {
                banco,
                tipoCuenta,
                cuenta,
                numeroCuenta: cuenta,
                titular,
                docTipo: docParts.prefix,
                docNum: docParts.num,
                documento: docParts.full,
                email
            };
            return { type, details, summary: buildMethodSummary(type, details) };
        }

        if (type === 'intercambio_factura') {
            const tipoIntercambio = normalizeText(document.getElementById('cli-pay-if-tipo').value) || '';
            const razonRif = normalizeText(document.getElementById('cli-pay-if-razon-rif').value);
            const porcentaje = normalizeText(document.getElementById('cli-pay-if-porcentaje').value);
            const plazoRaw = normalizeText(document.getElementById('cli-pay-if-plazo').value);
            const plazoDias = G.safeNum(plazoRaw, 0);
            const detalles = normalizeText(document.getElementById('cli-pay-if-detalles').value);

            if (!isEdit && !G.hasAnyValue(razonRif, porcentaje, plazoRaw, detalles)) {
                return { error: G.EMPTY_RECORD_MSG, focusId: 'cli-pay-if-razon-rif' };
            }
            const details = {
                tipoIntercambio,
                razonRif,
                razonSocialRif: razonRif,
                porcentaje,
                porcentajeCompensacion: porcentaje,
                plazoDias,
                detalles
            };
            return { type, details, summary: buildMethodSummary(type, details) };
        }

        if (type === 'especias_productos') {
            const productos = normalizeText(document.getElementById('cli-pay-ep-productos').value);
            const valoracion = normalizeText(document.getElementById('cli-pay-ep-valoracion').value);
            const frecuencia = normalizeText(document.getElementById('cli-pay-ep-frecuencia').value);
            const responsable = normalizeText(document.getElementById('cli-pay-ep-responsable').value);
            const detalles = normalizeText(document.getElementById('cli-pay-ep-detalles').value);

            if (!isEdit && !G.hasAnyValue(productos, responsable, detalles)) {
                return { error: G.EMPTY_RECORD_MSG, focusId: 'cli-pay-ep-productos' };
            }
            const details = {
                productos,
                valoracion,
                referenciaValoracion: valoracion,
                frecuencia,
                responsable,
                detalles
            };
            return { type, details, summary: buildMethodSummary(type, details) };
        }

        return { error: 'Modalidad de pago no reconocida.' };
    }

    async function readLocalMethodsAll() {
        if (global.ViasaStorage && typeof global.ViasaStorage.obtenerColeccion === 'function') {
            try {
                const list = await global.ViasaStorage.obtenerColeccion(STORE_METHODS);
                if (Array.isArray(list)) return list;
            } catch (_) {
                // fallback localStorage
            }
        }
        try {
            const raw = localStorage.getItem(LS_KEY);
            const parsed = raw ? JSON.parse(raw) : [];
            return Array.isArray(parsed) ? parsed : [];
        } catch (_) {
            return [];
        }
    }

    async function writeStoreLocally(storeName, items, syncStatus = 'synced') {
        const now = new Date().toISOString();
        const deviceId = getDeviceId();
        const normalizedList = (Array.isArray(items) ? items : []).map(item => ({
            ...item,
            sync_status: item?.sync_status || syncStatus,
            device_id: item?.device_id || deviceId,
            updated_at: item?.updated_at || now
        }));

        try {
            if (storeName === STORE_METHODS) {
                localStorage.setItem(LS_KEY, JSON.stringify(normalizedList));
            }
        } catch (_) {}

        const sync = global.ViasaCloudDataSync;
        if (sync && typeof sync._origGuardarColeccion === 'function') {
            await sync._origGuardarColeccion(storeName, normalizedList, { fromRemoteSync: true });
            if (typeof sync._guardarColeccionSilenciosoLocal === 'function') {
                sync._guardarColeccionSilenciosoLocal(storeName, normalizedList);
            }
            if (typeof sync._actualizarHashLocal === 'function') {
                sync._actualizarHashLocal(storeName, normalizedList);
            }
        } else if (global.ViasaStorage && typeof global.ViasaStorage.guardarColeccion === 'function') {
            await global.ViasaStorage.guardarColeccion(storeName, normalizedList);
        }
        if (global.ViasaStorage && typeof global.ViasaStorage.setItem === 'function') {
            try { global.ViasaStorage.setItem(`col_${storeName}`, normalizedList); } catch (_) {}
        }
        return normalizedList;
    }

    async function writeClientPaymentMethodsLocally(clientId, clientMethods, syncStatus = 'pending') {
        const cid = String(clientId || '');
        if (!cid) return;

        const allExisting = await readLocalMethodsAll();
        const others = allExisting.filter(m => String(m?.client_id || '') !== cid);
        const stamped = clientMethods.map(m => ({
            ...normalizeMethodRecord(m, cid),
            client_id: cid,
            sync_status: syncStatus,
            device_id: getDeviceId(),
            updated_at: m.updated_at || new Date().toISOString()
        }));
        await writeStoreLocally(STORE_METHODS, [...others, ...stamped], syncStatus);

        if (global.ViasaStorage && typeof global.ViasaStorage.obtenerColeccion === 'function') {
            const clients = await global.ViasaStorage.obtenerColeccion(STORE_CLIENTS);
            if (Array.isArray(clients)) {
                let changed = false;
                const updatedClients = clients.map(c => {
                    if (String(c?.id || '') !== cid) return c;
                    changed = true;
                    return {
                        ...c,
                        payment_methods: stamped,
                        sync_status: syncStatus,
                        device_id: getDeviceId(),
                        updated_at: new Date().toISOString(),
                        last_modified_at: new Date().toISOString()
                    };
                });
                if (changed) {
                    await writeStoreLocally(STORE_CLIENTS, updatedClients, syncStatus);
                }
            }
        }

        if (global.ViasaApp && Array.isArray(global.ViasaApp.clientes)) {
            const idx = global.ViasaApp.clientes.findIndex(c => String(c?.id || '') === cid);
            if (idx !== -1) {
                global.ViasaApp.clientes[idx] = {
                    ...global.ViasaApp.clientes[idx],
                    payment_methods: stamped
                };
                if (typeof global.ViasaApp.renderCRM === 'function' && document.getElementById('crm-content')) {
                    global.ViasaApp.renderCRM();
                }
            }
        }
    }

    async function callBackendPaymentApi(method, clientId, methodIdOrEmpty = '', payload = null) {
        const sync = global.ViasaCloudDataSync;
        if (!sync || !sync.backendAvailable || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
            return { supported: false };
        }
        const base = (sync.cloudServerUrl || global.location.origin || '').replace(/\/+$/, '');
        const suffix = methodIdOrEmpty ? `/${encodeURIComponent(methodIdOrEmpty)}` : '';
        const url = `${base}/api/v1/clients/${encodeURIComponent(clientId)}/payment-methods${suffix}`;
        try {
            const headers = { 'X-VIASA-Device-Id': getDeviceId() };
            const opts = { method, cache: 'no-store', headers };
            if (payload && method !== 'GET') {
                headers['Content-Type'] = 'application/json';
                opts.body = JSON.stringify({ ...payload, device_id: getDeviceId() });
            }
            const res = await fetch(url, opts);
            const ct = (res.headers && res.headers.get('content-type')) || '';
            if (!ct.includes('application/json')) {
                return { supported: false, status: res.status };
            }
            const data = await res.json();
            return {
                supported: true,
                ok: res.ok && data && data.ok !== false && data.success !== false,
                status: res.status,
                data
            };
        } catch (err) {
            return { supported: false, error: err?.message || 'network_error' };
        }
    }

    function notifySameOriginTabs(clientId) {
        const sync = global.ViasaCloudDataSync;
        if (sync && sync.bcChannel) {
            try {
                sync.bcChannel.postMessage({
                    type: 'SYNC_COLLECTION',
                    collection: STORE_METHODS,
                    nodeId: getDeviceId(),
                    clientId,
                    timestamp: Date.now()
                });
            } catch (_) {}
        }
    }

    async function persistChangeForExistingClient(cid, snapshotMethods, action, targetMethod, deletedId = '') {
        if (!cid) return;

        await writeClientPaymentMethodsLocally(cid, snapshotMethods, 'pending');

        let apiRes = { supported: false };
        if (action === 'add' && targetMethod) {
            apiRes = await callBackendPaymentApi('POST', cid, '', targetMethod);
        } else if (action === 'edit' && targetMethod) {
            apiRes = await callBackendPaymentApi('PUT', cid, targetMethod.id, targetMethod);
        } else if (action === 'delete' && deletedId) {
            apiRes = await callBackendPaymentApi('DELETE', cid, deletedId);
            if (!apiRes.ok && apiRes.status === 404) {
                apiRes = await callBackendPaymentApi('PUT', cid, '', { payment_methods: snapshotMethods });
            }
        } else {
            apiRes = await callBackendPaymentApi('PUT', cid, '', { payment_methods: snapshotMethods });
        }

        if (apiRes.supported && apiRes.ok) {
            const finalList = (Array.isArray(apiRes.data?.payment_methods) && state.pendingPersistCount <= 1)
                ? apiRes.data.payment_methods.map(m => normalizeMethodRecord(m, cid)).filter(Boolean)
                : snapshotMethods;
            if (state.pendingPersistCount <= 1 && state.clientId === cid) {
                state.methods = finalList;
                renderMethodsList();
            }
            await writeClientPaymentMethodsLocally(cid, finalList, 'synced');
            notifySameOriginTabs(cid);
            return;
        }

        if (global.ViasaStorage && typeof global.ViasaStorage.guardarColeccion === 'function') {
            try {
                const allMethods = await readLocalMethodsAll();
                await global.ViasaStorage.guardarColeccion(STORE_METHODS, allMethods);
                const clients = await global.ViasaStorage.obtenerColeccion(STORE_CLIENTS);
                if (Array.isArray(clients)) {
                    await global.ViasaStorage.guardarColeccion(STORE_CLIENTS, clients);
                }
            } catch (_) {}
        }
    }

    function enqueuePersistForExistingClient(action, targetMethod, deletedId = '') {
        const cid = String(state.clientId || '').trim();
        if (!cid) return Promise.resolve();

        const snapshotMethods = state.methods.map(m => normalizeMethodRecord(m, cid)).filter(Boolean);
        state.pendingPersistCount += 1;
        state.persistQueue = state.persistQueue
            .then(() => persistChangeForExistingClient(cid, snapshotMethods, action, targetMethod, deletedId))
            .catch(() => {})
            .finally(() => {
                state.pendingPersistCount = Math.max(0, state.pendingPersistCount - 1);
            });
        return state.persistQueue;
    }

    async function saveModal() {
        const crudModal = document.getElementById('modal-cli-payment-crud');
        if (!crudModal || !crudModal.classList.contains('active')) return;
        const parsed = readAndValidateModalPayload();
        if (parsed.error) {
            showModalError(parsed.error);
            if (parsed.focusId) {
                const el = document.getElementById(parsed.focusId);
                if (el) el.focus();
            }
            return;
        }

        const mode = document.getElementById('cli-pay-modal-mode').value;
        const editId = document.getElementById('cli-pay-modal-id').value;
        const now = new Date().toISOString();
        let savedMethod = null;

        if (mode === 'edit' && editId) {
            const idx = state.methods.findIndex(m => m.id === editId);
            if (idx !== -1) {
                savedMethod = normalizeMethodRecord({
                    ...state.methods[idx],
                    type: parsed.type,
                    summary: parsed.summary,
                    details: parsed.details,
                    updated_at: now,
                    sync_status: 'pending'
                }, state.clientId);
                state.methods[idx] = savedMethod;
                state.selectedId = savedMethod.id;
            }
        } else {
            const newId = `CPAY-${Date.now().toString().slice(-6)}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
            savedMethod = normalizeMethodRecord({
                id: newId,
                client_id: state.clientId || '',
                type: parsed.type,
                summary: parsed.summary,
                details: parsed.details,
                created_at: now,
                updated_at: now,
                sync_status: 'pending'
            }, state.clientId);
            state.methods.push(savedMethod);
            state.selectedId = savedMethod.id;
        }

        renderMethodsList();
        closeCrudModal();
        showToast('✓ Datos de pago guardados');

        if (state.clientId) {
            await enqueuePersistForExistingClient(mode === 'edit' ? 'edit' : 'add', savedMethod);
        }
    }

    async function confirmDeleteModal() {
        const delId = document.getElementById('cli-pay-delete-id')?.value || state.selectedId;
        if (!delId) {
            closeDeleteModal();
            return;
        }
        state.methods = state.methods.filter(m => m.id !== delId);
        if (state.selectedId === delId) {
            state.selectedId = state.methods[0]?.id || '';
        }
        closeDeleteModal();
        renderMethodsList();
        showToast('✓ Método de pago eliminado');

        if (state.clientId) {
            await enqueuePersistForExistingClient('delete', null, delId);
        }
    }

    async function loadForClient(cli = null) {
        init();
        state.clientId = cli && cli.id ? String(cli.id) : '';
        state.selectedId = '';

        if (!cli) {
            state.methods = [];
            renderMethodsList();
            return;
        }

        const cid = state.clientId;
        let resolved = [];

        if (cid) {
            const apiRes = await callBackendPaymentApi('GET', cid);
            if (apiRes.supported && apiRes.ok && Array.isArray(apiRes.data?.payment_methods) && apiRes.data.payment_methods.length > 0) {
                resolved = apiRes.data.payment_methods.map(m => normalizeMethodRecord(m, cid)).filter(Boolean);
            }
        }

        if (!resolved.length && cid) {
            const localAll = await readLocalMethodsAll();
            const forCli = localAll.filter(m => String(m?.client_id || '') === cid);
            if (forCli.length > 0) {
                resolved = forCli.map(m => normalizeMethodRecord(m, cid)).filter(Boolean);
            }
        }

        if (!resolved.length && Array.isArray(cli.payment_methods)) {
            resolved = cli.payment_methods.map(m => normalizeMethodRecord(m, cid)).filter(Boolean);
        }

        state.methods = resolved;
        if (state.methods.length > 0) {
            state.selectedId = state.methods[0].id;
            const selType = document.getElementById('cli-pay-type-select');
            if (selType && PAYMENT_TYPES[state.methods[0].type]) {
                selType.value = state.methods[0].type;
            }
        }
        renderMethodsList();
    }

    function getCurrentMethods() {
        return state.methods.map(m => normalizeMethodRecord(m, state.clientId)).filter(Boolean);
    }

    async function syncClientMethodsAfterSave(cliObj) {
        if (!cliObj || !cliObj.id) return;
        const cid = String(cliObj.id);
        try { await state.persistQueue; } catch (_) {}
        state.clientId = cid;
        state.methods = (Array.isArray(cliObj.payment_methods) ? cliObj.payment_methods : state.methods)
            .map(m => normalizeMethodRecord(m, cid))
            .filter(Boolean);

        await writeClientPaymentMethodsLocally(cid, state.methods, 'pending');
        const apiRes = await callBackendPaymentApi('PUT', cid, '', { payment_methods: state.methods });
        if (apiRes.supported && apiRes.ok) {
            if (Array.isArray(apiRes.data?.payment_methods)) {
                state.methods = apiRes.data.payment_methods.map(m => normalizeMethodRecord(m, cid)).filter(Boolean);
            }
            await writeClientPaymentMethodsLocally(cid, state.methods, 'synced');
            notifySameOriginTabs(cid);
        }
    }

    async function deleteAllForClient(clientId) {
        const cid = String(clientId || '').trim();
        if (!cid) return;
        const allExisting = await readLocalMethodsAll();
        const remaining = allExisting.filter(m => String(m?.client_id || '') !== cid);
        await writeStoreLocally(STORE_METHODS, remaining, 'pending');
        await callBackendPaymentApi('PUT', cid, '', { payment_methods: [] });
        if (state.clientId === cid) {
            state.methods = [];
            state.selectedId = '';
            renderMethodsList();
        }
    }

    async function syncFromRemote(sourceStore = '') {
        if (state.isSyncingRemote) return;
        state.isSyncingRemote = true;
        try {
            const allMethods = await readLocalMethodsAll();
            const byClient = new Map();
            for (const rawM of allMethods) {
                const cid = String(rawM?.client_id || '');
                if (!cid) continue;
                const norm = normalizeMethodRecord(rawM, cid);
                if (!norm) continue;
                if (!byClient.has(cid)) byClient.set(cid, []);
                byClient.get(cid).push(norm);
            }

            if (global.ViasaApp && Array.isArray(global.ViasaApp.clientes)) {
                let updatedAny = false;
                global.ViasaApp.clientes = global.ViasaApp.clientes.map(c => {
                    const cid = String(c?.id || '');
                    if (!cid) return c;
                    if (byClient.has(cid)) {
                        updatedAny = true;
                        return { ...c, payment_methods: byClient.get(cid) };
                    }
                    return c;
                });
                if (updatedAny && typeof global.ViasaApp.renderCRM === 'function' && document.getElementById('crm-content')) {
                    global.ViasaApp.renderCRM();
                }
            }

            const mainModal = document.getElementById('modal-cliente');
            const crudModal = document.getElementById('modal-cli-payment-crud');
            const isMainOpen = mainModal && mainModal.classList.contains('active');
            const isCrudOpen = crudModal && crudModal.classList.contains('active');

            if (isMainOpen && !isCrudOpen && state.clientId && state.pendingPersistCount === 0) {
                let latestForActive = byClient.get(state.clientId);
                if (!latestForActive && global.ViasaApp && Array.isArray(global.ViasaApp.clientes)) {
                    const found = global.ViasaApp.clientes.find(c => String(c.id) === state.clientId);
                    if (found && Array.isArray(found.payment_methods)) {
                        latestForActive = found.payment_methods.map(m => normalizeMethodRecord(m, state.clientId)).filter(Boolean);
                    }
                }
                if (Array.isArray(latestForActive)) {
                    state.methods = latestForActive;
                    renderMethodsList();
                } else if (sourceStore === STORE_METHODS) {
                    const activeCli = global.ViasaApp?.clientes?.find(c => String(c.id) === state.clientId);
                    if (activeCli && Array.isArray(activeCli.payment_methods) && activeCli.payment_methods.length === 0) {
                        state.methods = [];
                        renderMethodsList();
                    }
                }
            }
        } finally {
            state.isSyncingRemote = false;
        }
    }

    function init() {
        if (state.initialized) return;
        state.initialized = true;
        populateBankSelects();

        const crudModal = document.getElementById('modal-cli-payment-crud');
        if (crudModal) {
            crudModal.addEventListener('click', ev => {
                if (ev.target === crudModal) closeCrudModal();
            });
        }
        const delModal = document.getElementById('modal-cli-payment-delete');
        if (delModal) {
            delModal.addEventListener('click', ev => {
                if (ev.target === delModal) closeDeleteModal();
            });
        }

        const cuentaInput = document.getElementById('cli-pay-tr-cuenta');
        if (cuentaInput) {
            cuentaInput.addEventListener('input', () => {
                const digits = cuentaInput.value.replace(/\D/g, '').slice(0, 20);
                if (cuentaInput.value !== digits) {
                    cuentaInput.value = digits;
                }
            });
        }

        document.addEventListener('keydown', ev => {
            if (ev.key !== 'Escape') return;
            const dModal = document.getElementById('modal-cli-payment-delete');
            if (dModal && dModal.classList.contains('active')) {
                ev.stopPropagation();
                closeDeleteModal();
                return;
            }
            const cModal = document.getElementById('modal-cli-payment-crud');
            if (cModal && cModal.classList.contains('active')) {
                ev.stopPropagation();
                closeCrudModal();
            }
        });
    }

    document.addEventListener('DOMContentLoaded', init);

    const api = {
        init,
        loadForClient,
        selectMethod,
        openAddModal,
        openEditModal,
        closeCrudModal,
        openDeleteModal,
        closeDeleteModal,
        saveModal,
        confirmDeleteModal,
        getCurrentMethods,
        syncClientMethodsAfterSave,
        deleteAllForClient,
        syncFromRemote
    };

    global.ViasaClientPaymentMethodsEngine = api;
    global.openAddClientPaymentMethodModal = openAddModal;
    global.openEditClientPaymentMethodModal = openEditModal;
    global.openDeleteClientPaymentMethodModal = openDeleteModal;
    global.closeClientPaymentModal = closeCrudModal;
    global.closeClientPaymentDeleteModal = closeDeleteModal;
    global.saveClientPaymentMethod = saveModal;
    global.confirmDeleteClientPaymentMethod = confirmDeleteModal;
})(window);
