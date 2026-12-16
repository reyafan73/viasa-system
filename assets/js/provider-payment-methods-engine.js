/**
 * ============================================================================
 * VIASA SYSTEM — GESTOR DE DATOS Y MÉTODOS DE PAGO DEL PROVEEDOR
 * Modalidades:
 *  1) pago_movil           -> Pago Móvil
 *  2) transferencia        -> Pago por Transferencia Bancaria (20 dígitos)
 *  3) intercambio_factura  -> Por Intercambio de Factura
 *  4) especias_productos   -> En Especias o Productos
 * Persistencia: IndexedDB (provider_payment_methods + proveedores), LocalStorage,
 * API REST (/api/v1/providers/:id/payment-methods) y WebSocket en tiempo real.
 * ============================================================================
 */
(function (global) {
    'use strict';

    const STORE_METHODS = 'provider_payment_methods';
    const STORE_PROVIDERS = 'proveedores';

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
            label: 'Pago por Transferencia Bancaria',
            badge: 'Transferencia Bancaria',
            icon: 'fa-solid fa-building-columns',
            saveLabel: '💾 Guardar Transferencia'
        },
        intercambio_factura: {
            label: 'Por Intercambio de Factura',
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
        providerId: '',
        methods: [],
        selectedId: '',
        hasExplicitMethodsArray: false,
        isSaving: false,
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
        return /^04(12|14|16|24|26|0\d|[1-9]\d)-\d{7}$/.test(phone) && /^04\d{2}-\d{7}$/.test(phone);
    }

    function normalizeDocParts(prefixRaw, numRaw) {
        const prefix = ['V', 'E', 'J', 'G'].includes(String(prefixRaw || '').toUpperCase())
            ? String(prefixRaw).toUpperCase()
            : 'J';
        let num = String(numRaw || '').trim().toUpperCase().replace(/^[VEJG][-\s]?/, '');
        num = num.replace(/\s+/g, '');
        return {
            prefix,
            num,
            full: num ? `${prefix}-${num}` : ''
        };
    }

    function splitDocString(rawDoc, defaultPrefix = 'J') {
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
        let el = document.getElementById('viasa-prv-pay-toast');
        if (!el) {
            el = document.createElement('div');
            el.id = 'viasa-prv-pay-toast';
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
            const cta = d.cuenta || '';
            const ctaShort = cta.length >= 8 ? `${cta.slice(0, 4)}...${cta.slice(-4)}` : cta;
            const doc = d.documento || (d.docTipo && d.docNum ? `${d.docTipo}-${d.docNum}` : '');
            return [d.banco, d.tipoCuenta, ctaShort, d.titular, doc, d.email].filter(Boolean).join(' • ') || 'Transferencia Bancaria (Por completar)';
        }
        if (type === 'intercambio_factura') {
            return [d.tipoIntercambio, d.razonRif, d.porcentaje, d.plazoDias !== undefined ? `${d.plazoDias} días` : '', d.detalles]
                .filter(Boolean).join(' • ') || 'Intercambio de Factura (Por completar)';
        }
        if (type === 'especias_productos') {
            return [d.productos, d.valoracion, d.frecuencia, d.responsable, d.detalles]
                .filter(Boolean).join(' • ') || 'Pago en Especias (Por completar)';
        }
        return normalizeText(d.summary || 'Método de Pago');
    }

    function normalizeMethodRecord(raw, providerId = '') {
        if (!raw || typeof raw !== 'object') return null;
        const type = PAYMENT_TYPES[raw.type] ? raw.type : 'pago_movil';
        const details = (raw.details && typeof raw.details === 'object') ? { ...raw.details } : {};
        const id = String(raw.id || `PAY-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
        const summary = normalizeText(raw.summary || '') || buildMethodSummary(type, details);
        const now = new Date().toISOString();
        return {
            id,
            provider_id: String(raw.provider_id || providerId || ''),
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

    function parseLegacyPaymentString(prv) {
        if (!prv || typeof prv !== 'object') return [];
        const rawMain = normalizeText(prv.pagoMovil || '');
        const rawBank = normalizeText(prv.bancoPago || '');
        if (!rawMain && !rawBank) return [];

        const combined = rawMain && rawBank && !rawMain.toLowerCase().includes(rawBank.toLowerCase())
            ? `${rawMain} | ${rawBank}`
            : (rawMain || rawBank);

        // Si trae número de cuenta de 20 dígitos, migrar como Transferencia Bancaria
        const accMatch = combined.replace(/[-\s]/g, '').match(/\b\d{20}\b/);
        if (accMatch) {
            const docMatch = combined.match(/\b([VEJG])[-\s]?(\d[\d.-]{4,14}\d)\b/i);
            const docParts = docMatch ? normalizeDocParts(docMatch[1], docMatch[2]) : { prefix: 'J', num: '', full: '' };
            const bankVal = matchBankValue(rawBank || combined);
            const method = normalizeMethodRecord({
                id: `PAY-MIG-${prv.id || Date.now()}`,
                provider_id: prv.id || '',
                type: 'transferencia',
                details: {
                    banco: bankVal,
                    tipoCuenta: 'Corriente',
                    cuenta: accMatch[0],
                    titular: prv.nombreEmpresa || '',
                    docTipo: docParts.prefix,
                    docNum: docParts.num,
                    documento: docParts.full,
                    email: ''
                }
            }, prv.id || '');
            return method ? [method] : [];
        }

        // Parsear partes tipo "0424-8192039 | J-00084729-1 | BNC"
        const parts = combined.split(/[|•]/).map(s => s.trim()).filter(Boolean);
        let telefono = '';
        let docFull = '';
        let docTipo = 'J';
        let docNum = '';
        let bancoRaw = '';
        const extraTitular = [];

        for (const part of parts) {
            const cleanDigits = part.replace(/\D/g, '');
            if (!telefono && /^0?4\d{9}$/.test(cleanDigits)) {
                telefono = formatPhoneVE(cleanDigits);
                continue;
            }
            const docMatch = part.match(/^([VEJG])[-\s]?(\d[\d.-]{4,14}\d?)$/i);
            if (!docFull && docMatch) {
                const dp = normalizeDocParts(docMatch[1], docMatch[2]);
                docTipo = dp.prefix;
                docNum = dp.num;
                docFull = dp.full;
                continue;
            }
            const candidateBank = matchBankValue(part);
            const isKnownBank = VENEZUELAN_BANKS.some(b => b.value === candidateBank && (part.toLowerCase().includes(b.value.toLowerCase()) || b.aliases.some(a => part.toLowerCase().includes(a))));
            if (isKnownBank) {
                if (!bancoRaw) bancoRaw = candidateBank;
                continue;
            }
            if (!bancoRaw && parts.length >= 2 && part === parts[parts.length - 1] && part.length <= 40) {
                bancoRaw = candidateBank;
            } else {
                extraTitular.push(part);
            }
        }

        if (!bancoRaw && rawBank) {
            bancoRaw = matchBankValue(rawBank);
        }
        if (!bancoRaw) {
            bancoRaw = VENEZUELAN_BANKS[0].value;
        }

        const method = normalizeMethodRecord({
            id: `PAY-MIG-${prv.id || Date.now()}`,
            provider_id: prv.id || '',
            type: 'pago_movil',
            details: {
                banco: bancoRaw,
                telefono,
                docTipo,
                docNum,
                documento: docFull,
                titular: extraTitular.join(' '),
                observaciones: ''
            }
        }, prv.id || '');
        if (method) method._migratedFromLegacy = true;

        return method ? [method] : [];
    }

    function populateBankSelects() {
        const ids = ['pay-pm-banco', 'pay-tr-banco'];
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

    function syncHiddenLegacySummary() {
        const hiddenInput = document.getElementById('prv-pagomovil');
        if (!hiddenInput) return;
        if (!state.methods.length) {
            hiddenInput.value = '';
            return;
        }
        const primary = state.methods.find(m => m.type === 'pago_movil') || state.methods[0];
        hiddenInput.value = primary.summary || '';
    }

    function renderMethodsList() {
        const listEl = document.getElementById('prv-pay-methods-list');
        const badgeEl = document.getElementById('prv-pay-count-badge');
        const btnEdit = document.getElementById('btn-prv-pay-edit');
        const btnDel = document.getElementById('btn-prv-pay-del');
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
                <div class="prv-pay-empty">
                    <i class="fa-regular fa-credit-card" aria-hidden="true"></i>
                    <span>No hay modalidades de pago configuradas. Seleccione una modalidad arriba y presione <strong>+ Agregar</strong>.</span>
                </div>
            `;
            syncHiddenLegacySummary();
            return;
        }

        listEl.innerHTML = state.methods.map(m => {
            const meta = PAYMENT_TYPES[m.type] || PAYMENT_TYPES.pago_movil;
            const selectedClass = m.id === state.selectedId ? ' is-selected' : '';
            const safeSummary = escapeHtml(m.summary || buildMethodSummary(m.type, m.details));
            return `
                <button type="button"
                        class="prv-pay-item-card${selectedClass}"
                        data-pay-id="${escapeHtml(m.id)}"
                        data-pay-type="${escapeHtml(m.type)}"
                        onclick="window.ViasaProviderPaymentMethodsEngine.selectMethod('${escapeHtml(m.id)}')"
                        aria-pressed="${m.id === state.selectedId ? 'true' : 'false'}">
                    <span class="prv-pay-item-badge">
                        <i class="${meta.icon}" aria-hidden="true" style="margin-right: 5px;"></i>${escapeHtml(meta.badge)}
                    </span>
                    <span class="prv-pay-item-summary">${safeSummary}</span>
                </button>
            `;
        }).join('');

        syncHiddenLegacySummary();
    }

    function selectMethod(methodId) {
        const idStr = String(methodId || '');
        state.selectedId = (state.selectedId === idStr) ? '' : idStr;
        const selected = state.methods.find(m => m.id === state.selectedId);
        if (selected) {
            const typeSel = document.getElementById('prv-pay-type-select');
            if (typeSel && PAYMENT_TYPES[selected.type]) {
                typeSel.value = selected.type;
            }
        }
        renderMethodsList();
    }

    function showModalError(msg) {
        const errEl = document.getElementById('prv-pay-modal-error');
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
            const panel = document.getElementById(`prv-pay-panel-${t}`);
            if (panel) {
                panel.style.display = (t === type) ? 'flex' : 'none';
            }
        }
    }

    function clearAndPopulateModalFields(type, methodObj = null) {
        populateBankSelects();
        showModalError('');
        const details = (methodObj && methodObj.details) ? methodObj.details : {};

        if (type === 'pago_movil') {
            ensureBankOption('pay-pm-banco', details.banco || '');
            document.getElementById('pay-pm-telefono').value = details.telefono || '';
            const docSplit = details.docNum
                ? { prefix: details.docTipo || 'J', num: details.docNum }
                : splitDocString(details.documento || '', 'J');
            document.getElementById('pay-pm-doc-tipo').value = ['V', 'E', 'J', 'G'].includes(docSplit.prefix) ? docSplit.prefix : 'J';
            document.getElementById('pay-pm-doc-num').value = docSplit.num || '';
            document.getElementById('pay-pm-titular').value = details.titular || '';
            document.getElementById('pay-pm-obs').value = details.observaciones || '';
        } else if (type === 'transferencia') {
            ensureBankOption('pay-tr-banco', details.banco || '');
            document.getElementById('pay-tr-tipo').value = details.tipoCuenta || 'Corriente';
            document.getElementById('pay-tr-cuenta').value = details.cuenta || '';
            document.getElementById('pay-tr-titular').value = details.titular || (document.getElementById('prv-nombre')?.value.trim() || '');
            const docSplit = details.docNum
                ? { prefix: details.docTipo || 'J', num: details.docNum }
                : splitDocString(details.documento || (document.getElementById('prv-rif')?.value.trim() || ''), 'J');
            document.getElementById('pay-tr-doc-tipo').value = ['V', 'E', 'J', 'G'].includes(docSplit.prefix) ? docSplit.prefix : 'J';
            document.getElementById('pay-tr-doc-num').value = docSplit.num || '';
            document.getElementById('pay-tr-email').value = details.email || '';
        } else if (type === 'intercambio_factura') {
            document.getElementById('pay-if-tipo').value = details.tipoIntercambio || 'Cruce Total 100%';
            let defaultRazonRif = details.razonRif || '';
            if (!methodObj && !defaultRazonRif) {
                const prvName = document.getElementById('prv-nombre')?.value.trim() || '';
                const prvRif = document.getElementById('prv-rif')?.value.trim() || '';
                defaultRazonRif = [prvName, prvRif].filter(Boolean).join(' / ');
            }
            document.getElementById('pay-if-razon-rif').value = defaultRazonRif;
            document.getElementById('pay-if-porcentaje').value = details.porcentaje || '100%';
            document.getElementById('pay-if-plazo').value = details.plazoDias !== undefined ? details.plazoDias : 15;
            document.getElementById('pay-if-detalles').value = details.detalles || '';
        } else if (type === 'especias_productos') {
            document.getElementById('pay-ep-productos').value = details.productos || '';
            document.getElementById('pay-ep-valoracion').value = details.valoracion || 'Precio Mostrador';
            document.getElementById('pay-ep-frecuencia').value = details.frecuencia || 'Semanal';
            document.getElementById('pay-ep-responsable').value = details.responsable || '';
            document.getElementById('pay-ep-detalles').value = details.detalles || '';
        }
    }

    function openAddModal() {
        const modal = document.getElementById('modal-prv-payment-crud');
        if (!modal) return;
        const typeSelect = document.getElementById('prv-pay-type-select');
        const type = (typeSelect && PAYMENT_TYPES[typeSelect.value]) ? typeSelect.value : 'pago_movil';
        const meta = PAYMENT_TYPES[type];

        document.getElementById('prv-pay-modal-mode').value = 'add';
        document.getElementById('prv-pay-modal-id').value = '';
        document.getElementById('prv-pay-modal-type').value = type;
        document.getElementById('prv-pay-modal-icon').className = meta.icon;
        document.getElementById('prv-pay-modal-title').textContent = `Agregar ${meta.label}`;
        document.getElementById('btn-prv-pay-save-label').textContent = meta.saveLabel;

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

        const modal = document.getElementById('modal-prv-payment-crud');
        if (!modal) return;
        const type = PAYMENT_TYPES[existing.type] ? existing.type : 'pago_movil';
        const meta = PAYMENT_TYPES[type];

        document.getElementById('prv-pay-modal-mode').value = 'edit';
        document.getElementById('prv-pay-modal-id').value = existing.id;
        document.getElementById('prv-pay-modal-type').value = type;
        document.getElementById('prv-pay-modal-icon').className = meta.icon;
        document.getElementById('prv-pay-modal-title').textContent = `Modificar ${meta.label}`;
        document.getElementById('btn-prv-pay-save-label').textContent = meta.saveLabel;

        switchModalPanel(type);
        clearAndPopulateModalFields(type, existing);
        modal.classList.add('active');
    }

    function closeCrudModal() {
        const modal = document.getElementById('modal-prv-payment-crud');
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
        const modal = document.getElementById('modal-prv-payment-delete');
        if (!modal) return;
        const meta = PAYMENT_TYPES[existing.type] || PAYMENT_TYPES.pago_movil;
        document.getElementById('prv-pay-delete-id').value = existing.id;
        document.getElementById('prv-pay-delete-msg').textContent =
            `¿Desea eliminar este método de pago (${meta.label} - ${existing.summary})?`;
        modal.classList.add('active');
    }

    function closeDeleteModal() {
        const modal = document.getElementById('modal-prv-payment-delete');
        if (modal) modal.classList.remove('active');
    }

    function readAndValidateModalPayload() {
        const G = global.ViasaFormGuard || {
            EMPTY_RECORD_MSG: 'Ingresa al menos un dato para guardar el registro',
            safeNum: (v, d = 0) => (Number.isFinite(Number(v)) && v !== '' ? Number(v) : d),
            hasAnyValue: (...a) => a.some(x => String(x || '').trim() !== '')
        };
        const isEdit = (document.getElementById('prv-pay-modal-mode')?.value || '') === 'edit';
        const type = document.getElementById('prv-pay-modal-type').value;

        if (type === 'pago_movil') {
            const banco = normalizeText(document.getElementById('pay-pm-banco').value);
            const rawTel = normalizeText(document.getElementById('pay-pm-telefono').value);
            const telefono = rawTel ? formatPhoneVE(rawTel) : '';
            const docTipo = document.getElementById('pay-pm-doc-tipo').value;
            const docRaw = normalizeText(document.getElementById('pay-pm-doc-num').value);
            const docParts = docRaw ? normalizeDocParts(docTipo, docRaw) : { prefix: docTipo || 'J', num: '', full: '' };
            const titular = normalizeText(document.getElementById('pay-pm-titular').value);
            const observaciones = normalizeText(document.getElementById('pay-pm-obs').value);

            if (!isEdit && !G.hasAnyValue(banco, rawTel, docRaw, titular, observaciones)) {
                return { error: G.EMPTY_RECORD_MSG, focusId: 'pay-pm-banco' };
            }
            if (telefono) document.getElementById('pay-pm-telefono').value = telefono;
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
            const banco = normalizeText(document.getElementById('pay-tr-banco').value);
            const tipoCuenta = normalizeText(document.getElementById('pay-tr-tipo').value) || '';
            const cuenta = String(document.getElementById('pay-tr-cuenta').value || '').replace(/[\s-]/g, '');
            const titular = normalizeText(document.getElementById('pay-tr-titular').value);
            const docTipo = document.getElementById('pay-tr-doc-tipo').value;
            const docRaw = normalizeText(document.getElementById('pay-tr-doc-num').value);
            const docParts = docRaw ? normalizeDocParts(docTipo, docRaw) : { prefix: docTipo || 'J', num: '', full: '' };
            const email = normalizeText(document.getElementById('pay-tr-email').value);

            if (!isEdit && !G.hasAnyValue(banco, cuenta, titular, docRaw, email)) {
                return { error: G.EMPTY_RECORD_MSG, focusId: 'pay-tr-banco' };
            }
            if (cuenta) document.getElementById('pay-tr-cuenta').value = cuenta;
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
            const tipoIntercambio = normalizeText(document.getElementById('pay-if-tipo').value) || '';
            const razonRif = normalizeText(document.getElementById('pay-if-razon-rif').value);
            const porcentaje = normalizeText(document.getElementById('pay-if-porcentaje').value);
            const plazoRaw = normalizeText(document.getElementById('pay-if-plazo').value);
            const plazoDias = G.safeNum(plazoRaw, 0);
            const detalles = normalizeText(document.getElementById('pay-if-detalles').value);

            if (!isEdit && !G.hasAnyValue(razonRif, porcentaje, plazoRaw, detalles)) {
                return { error: G.EMPTY_RECORD_MSG, focusId: 'pay-if-razon-rif' };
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
            const productos = normalizeText(document.getElementById('pay-ep-productos').value);
            const valoracion = normalizeText(document.getElementById('pay-ep-valoracion').value);
            const frecuencia = normalizeText(document.getElementById('pay-ep-frecuencia').value);
            const responsable = normalizeText(document.getElementById('pay-ep-responsable').value);
            const detalles = normalizeText(document.getElementById('pay-ep-detalles').value);

            if (!isEdit && !G.hasAnyValue(productos, responsable, detalles)) {
                return { error: G.EMPTY_RECORD_MSG, focusId: 'pay-ep-productos' };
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
            const raw = localStorage.getItem('viasa_provider_payment_methods_v1');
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
                localStorage.setItem('viasa_provider_payment_methods_v1', JSON.stringify(normalizedList));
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

    async function writeProviderPaymentMethodsLocally(providerId, providerMethods, syncStatus = 'pending') {
        const pid = String(providerId || '');
        if (!pid) return;

        // 1. Actualizar store provider_payment_methods conservando registros de otros proveedores
        const allExisting = await readLocalMethodsAll();
        const others = allExisting.filter(m => String(m?.provider_id || '') !== pid);
        const stamped = providerMethods.map(m => ({
            ...normalizeMethodRecord(m, pid),
            provider_id: pid,
            sync_status: syncStatus,
            device_id: getDeviceId(),
            updated_at: m.updated_at || new Date().toISOString()
        }));
        await writeStoreLocally(STORE_METHODS, [...others, ...stamped], syncStatus);

        // 2. Actualizar registro del proveedor en store proveedores y en ViasaApp.proveedores
        const primary = stamped.find(m => m.type === 'pago_movil') || stamped[0] || null;
        const primaryBank = primary?.details?.banco || primary?.summary || '';
        const primaryAccount = primary?.type === 'transferencia' ? (primary.details?.cuenta || '') : '';
        const summaryStr = primary ? primary.summary : '';

        if (global.ViasaStorage && typeof global.ViasaStorage.obtenerColeccion === 'function') {
            const providers = await global.ViasaStorage.obtenerColeccion(STORE_PROVIDERS);
            if (Array.isArray(providers)) {
                let changed = false;
                const updatedProviders = providers.map(p => {
                    if (String(p?.id || '') !== pid) return p;
                    changed = true;
                    return {
                        ...p,
                        payment_methods: stamped,
                        pagoMovil: summaryStr,
                        bancoPago: primaryBank,
                        bancoNombre: primaryBank || p.bancoNombre || '',
                        cuentaBancaria: primaryAccount || p.cuentaBancaria || '',
                        sync_status: syncStatus,
                        device_id: getDeviceId(),
                        updated_at: new Date().toISOString()
                    };
                });
                if (changed) {
                    await writeStoreLocally(STORE_PROVIDERS, updatedProviders, syncStatus);
                }
            }
        }

        if (global.ViasaApp && Array.isArray(global.ViasaApp.proveedores)) {
            const idx = global.ViasaApp.proveedores.findIndex(p => String(p?.id || '') === pid);
            if (idx !== -1) {
                global.ViasaApp.proveedores[idx] = {
                    ...global.ViasaApp.proveedores[idx],
                    payment_methods: stamped,
                    pagoMovil: summaryStr,
                    bancoPago: primaryBank,
                    bancoNombre: primaryBank || global.ViasaApp.proveedores[idx].bancoNombre || '',
                    cuentaBancaria: primaryAccount || global.ViasaApp.proveedores[idx].cuentaBancaria || ''
                };
                if (typeof global.ViasaApp.renderProveedores === 'function') {
                    global.ViasaApp.renderProveedores();
                }
            }
        }
    }

    async function callBackendPaymentApi(method, providerId, methodIdOrEmpty = '', payload = null) {
        const sync = global.ViasaCloudDataSync;
        if (!sync || !sync.backendAvailable || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
            return { supported: false };
        }
        const base = (sync.cloudServerUrl || global.location.origin || '').replace(/\/+$/, '');
        const suffix = methodIdOrEmpty ? `/${encodeURIComponent(methodIdOrEmpty)}` : '';
        const url = `${base}/api/v1/providers/${encodeURIComponent(providerId)}/payment-methods${suffix}`;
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

    function notifySameOriginTabs(providerId) {
        const sync = global.ViasaCloudDataSync;
        if (sync && sync.bcChannel) {
            try {
                sync.bcChannel.postMessage({
                    type: 'SYNC_COLLECTION',
                    collection: STORE_METHODS,
                    nodeId: getDeviceId(),
                    providerId,
                    timestamp: Date.now()
                });
            } catch (_) {}
        }
    }

    async function persistChangeForExistingProvider(pid, snapshotMethods, hasMigratedUnsynced, action, targetMethod, deletedId = '') {
        if (!pid) return;

        await writeProviderPaymentMethodsLocally(pid, snapshotMethods, 'pending');

        let apiRes = { supported: false };
        if (hasMigratedUnsynced) {
            apiRes = await callBackendPaymentApi('PUT', pid, '', { payment_methods: snapshotMethods });
        } else if (action === 'add' && targetMethod) {
            apiRes = await callBackendPaymentApi('POST', pid, '', targetMethod);
        } else if (action === 'edit' && targetMethod) {
            apiRes = await callBackendPaymentApi('PUT', pid, targetMethod.id, targetMethod);
        } else if (action === 'delete' && deletedId) {
            apiRes = await callBackendPaymentApi('DELETE', pid, deletedId);
            if (!apiRes.ok && apiRes.status === 404) {
                apiRes = await callBackendPaymentApi('PUT', pid, '', { payment_methods: snapshotMethods });
            }
        } else {
            apiRes = await callBackendPaymentApi('PUT', pid, '', { payment_methods: snapshotMethods });
        }

        if (apiRes.supported && apiRes.ok) {
            const finalList = (Array.isArray(apiRes.data?.payment_methods) && state.pendingPersistCount <= 1)
                ? apiRes.data.payment_methods.map(m => normalizeMethodRecord(m, pid)).filter(Boolean)
                : snapshotMethods;
            if (state.pendingPersistCount <= 1 && state.providerId === pid) {
                state.methods = finalList;
                renderMethodsList();
            }
            await writeProviderPaymentMethodsLocally(pid, finalList, 'synced');
            notifySameOriginTabs(pid);
            return;
        }

        if (global.ViasaStorage && typeof global.ViasaStorage.guardarColeccion === 'function') {
            try {
                const allMethods = await readLocalMethodsAll();
                await global.ViasaStorage.guardarColeccion(STORE_METHODS, allMethods);
                const providers = await global.ViasaStorage.obtenerColeccion(STORE_PROVIDERS);
                if (Array.isArray(providers)) {
                    await global.ViasaStorage.guardarColeccion(STORE_PROVIDERS, providers);
                }
            } catch (_) {}
        }
    }

    function enqueuePersistForExistingProvider(action, targetMethod, deletedId = '') {
        const pid = String(state.providerId || '').trim();
        if (!pid) return Promise.resolve();

        const hasMigratedUnsynced = state.methods.some(m => m._migratedFromLegacy);
        state.methods.forEach(m => { delete m._migratedFromLegacy; });
        const snapshotMethods = state.methods.map(m => normalizeMethodRecord(m, pid)).filter(Boolean);

        state.pendingPersistCount += 1;
        state.persistQueue = state.persistQueue
            .then(() => persistChangeForExistingProvider(pid, snapshotMethods, hasMigratedUnsynced, action, targetMethod, deletedId))
            .catch(() => {})
            .finally(() => {
                state.pendingPersistCount = Math.max(0, state.pendingPersistCount - 1);
            });
        return state.persistQueue;
    }

    async function saveModal() {
        const crudModal = document.getElementById('modal-prv-payment-crud');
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

        const mode = document.getElementById('prv-pay-modal-mode').value;
        const editId = document.getElementById('prv-pay-modal-id').value;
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
                }, state.providerId);
                state.methods[idx] = savedMethod;
                state.selectedId = savedMethod.id;
            }
        } else {
            const newId = `PAY-${Date.now().toString().slice(-6)}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
            savedMethod = normalizeMethodRecord({
                id: newId,
                provider_id: state.providerId || '',
                type: parsed.type,
                summary: parsed.summary,
                details: parsed.details,
                created_at: now,
                updated_at: now,
                sync_status: 'pending'
            }, state.providerId);
            state.methods.push(savedMethod);
            state.selectedId = savedMethod.id;
        }

        state.hasExplicitMethodsArray = true;
        renderMethodsList();
        closeCrudModal();
        showToast('✓ Datos de pago guardados');

        if (state.providerId) {
            await enqueuePersistForExistingProvider(mode === 'edit' ? 'edit' : 'add', savedMethod);
        }
    }

    async function confirmDeleteModal() {
        const delId = document.getElementById('prv-pay-delete-id')?.value || state.selectedId;
        if (!delId) {
            closeDeleteModal();
            return;
        }
        state.methods = state.methods.filter(m => m.id !== delId);
        if (state.selectedId === delId) {
            state.selectedId = state.methods[0]?.id || '';
        }
        state.hasExplicitMethodsArray = true;
        closeDeleteModal();
        renderMethodsList();
        showToast('✓ Método de pago eliminado');

        if (state.providerId) {
            await enqueuePersistForExistingProvider('delete', null, delId);
        }
    }

    async function loadForProvider(prv = null) {
        init();
        state.providerId = prv && prv.id ? String(prv.id) : '';
        state.selectedId = '';

        if (!prv) {
            state.methods = [];
            state.hasExplicitMethodsArray = true;
            renderMethodsList();
            return;
        }

        const pid = state.providerId;
        let resolved = [];
        let explicit = false;

        // 1. Intentar consultar servidor si está online para asegurar última versión multi-dispositivo
        if (pid) {
            const apiRes = await callBackendPaymentApi('GET', pid);
            if (apiRes.supported && apiRes.ok && Array.isArray(apiRes.data?.payment_methods) && apiRes.data.payment_methods.length > 0) {
                resolved = apiRes.data.payment_methods.map(m => normalizeMethodRecord(m, pid)).filter(Boolean);
                explicit = true;
            }
        }

        // 2. Verificar store local provider_payment_methods
        if (!resolved.length && pid) {
            const localAll = await readLocalMethodsAll();
            const forPrv = localAll.filter(m => String(m?.provider_id || '') === pid);
            if (forPrv.length > 0) {
                resolved = forPrv.map(m => normalizeMethodRecord(m, pid)).filter(Boolean);
                explicit = true;
            }
        }

        // 3. Revisar propiedad payment_methods del proveedor
        if (!resolved.length && Array.isArray(prv.payment_methods)) {
            resolved = prv.payment_methods.map(m => normalizeMethodRecord(m, pid)).filter(Boolean);
            explicit = true;
        }

        // 4. Migración automática de datos legacy (pagoMovil / bancoPago) solo si nunca fue estructurado
        if (!explicit) {
            resolved = parseLegacyPaymentString(prv);
        }

        state.methods = resolved;
        state.hasExplicitMethodsArray = explicit;
        if (state.methods.length > 0) {
            state.selectedId = state.methods[0].id;
            const selType = document.getElementById('prv-pay-type-select');
            if (selType && PAYMENT_TYPES[state.methods[0].type]) {
                selType.value = state.methods[0].type;
            }
        }
        renderMethodsList();
    }

    function getCurrentMethods() {
        return state.methods.map(m => normalizeMethodRecord(m, state.providerId)).filter(Boolean);
    }

    function getExportPayload() {
        const list = getCurrentMethods();
        const primary = list.find(m => m.type === 'pago_movil') || list[0] || null;
        const bank = primary?.details?.banco || primary?.summary || '';
        const account = primary?.type === 'transferencia' ? (primary.details?.cuenta || '') : '';
        return {
            payment_methods: list,
            pagoMovil: primary ? primary.summary : '',
            bancoPago: bank,
            bancoNombre: bank,
            cuentaBancaria: account
        };
    }

    async function syncProviderMethodsAfterSave(proveedorObj) {
        if (!proveedorObj || !proveedorObj.id) return;
        const pid = String(proveedorObj.id);
        try { await state.persistQueue; } catch (_) {}
        state.providerId = pid;
        state.methods = (Array.isArray(proveedorObj.payment_methods) ? proveedorObj.payment_methods : state.methods)
            .map(m => normalizeMethodRecord(m, pid))
            .filter(Boolean);

        await writeProviderPaymentMethodsLocally(pid, state.methods, 'pending');
        const apiRes = await callBackendPaymentApi('PUT', pid, '', { payment_methods: state.methods });
        if (apiRes.supported && apiRes.ok) {
            if (Array.isArray(apiRes.data?.payment_methods)) {
                state.methods = apiRes.data.payment_methods.map(m => normalizeMethodRecord(m, pid)).filter(Boolean);
            }
            await writeProviderPaymentMethodsLocally(pid, state.methods, 'synced');
            notifySameOriginTabs(pid);
        }
    }

    async function syncFromRemote(sourceStore = '') {
        if (state.isSyncingRemote) return;
        state.isSyncingRemote = true;
        try {
            const allMethods = await readLocalMethodsAll();
            const byProvider = new Map();
            for (const rawM of allMethods) {
                const pid = String(rawM?.provider_id || '');
                if (!pid) continue;
                const norm = normalizeMethodRecord(rawM, pid);
                if (!norm) continue;
                if (!byProvider.has(pid)) byProvider.set(pid, []);
                byProvider.get(pid).push(norm);
            }

            if (global.ViasaApp && Array.isArray(global.ViasaApp.proveedores)) {
                let updatedAny = false;
                global.ViasaApp.proveedores = global.ViasaApp.proveedores.map(p => {
                    const pid = String(p?.id || '');
                    if (!pid) return p;
                    if (byProvider.has(pid)) {
                        const list = byProvider.get(pid);
                        const primary = list.find(m => m.type === 'pago_movil') || list[0] || null;
                        updatedAny = true;
                        return {
                            ...p,
                            payment_methods: list,
                            pagoMovil: primary ? primary.summary : '',
                            bancoPago: primary?.details?.banco || primary?.summary || ''
                        };
                    }
                    return p;
                });
                if (updatedAny && typeof global.ViasaApp.renderProveedores === 'function') {
                    global.ViasaApp.renderProveedores();
                }
            }

            const mainModal = document.getElementById('modal-proveedor');
            const crudModal = document.getElementById('modal-prv-payment-crud');
            const isMainOpen = mainModal && mainModal.classList.contains('active');
            const isCrudOpen = crudModal && crudModal.classList.contains('active');

            if (isMainOpen && !isCrudOpen && state.providerId && state.pendingPersistCount === 0) {
                let latestForActive = byProvider.get(state.providerId);
                if (!latestForActive && global.ViasaApp && Array.isArray(global.ViasaApp.proveedores)) {
                    const found = global.ViasaApp.proveedores.find(p => String(p.id) === state.providerId);
                    if (found && Array.isArray(found.payment_methods)) {
                        latestForActive = found.payment_methods.map(m => normalizeMethodRecord(m, state.providerId)).filter(Boolean);
                    }
                }
                if (Array.isArray(latestForActive)) {
                    state.methods = latestForActive;
                    renderMethodsList();
                } else if (sourceStore === STORE_METHODS) {
                    // Posible eliminación remota del último método
                    const activePrv = global.ViasaApp?.proveedores?.find(p => String(p.id) === state.providerId);
                    if (activePrv && Array.isArray(activePrv.payment_methods) && activePrv.payment_methods.length === 0) {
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

        // Cierre seguro con backdrop y Escape sin cerrar el modal principal
        const crudModal = document.getElementById('modal-prv-payment-crud');
        if (crudModal) {
            crudModal.addEventListener('click', ev => {
                if (ev.target === crudModal) closeCrudModal();
            });
        }
        const delModal = document.getElementById('modal-prv-payment-delete');
        if (delModal) {
            delModal.addEventListener('click', ev => {
                if (ev.target === delModal) closeDeleteModal();
            });
        }

        // Restringir input de cuenta bancaria a dígitos numéricos en tiempo real
        const cuentaInput = document.getElementById('pay-tr-cuenta');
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
            const dModal = document.getElementById('modal-prv-payment-delete');
            if (dModal && dModal.classList.contains('active')) {
                ev.stopPropagation();
                closeDeleteModal();
                return;
            }
            const cModal = document.getElementById('modal-prv-payment-crud');
            if (cModal && cModal.classList.contains('active')) {
                ev.stopPropagation();
                closeCrudModal();
            }
        });
    }

    document.addEventListener('DOMContentLoaded', init);

    const api = {
        init,
        loadForProvider,
        selectMethod,
        openAddModal,
        openEditModal,
        closeCrudModal,
        openDeleteModal,
        closeDeleteModal,
        saveModal,
        confirmDeleteModal,
        getCurrentMethods,
        getExportPayload,
        syncProviderMethodsAfterSave,
        syncFromRemote,
        parseLegacyPaymentString
    };

    global.ViasaProviderPaymentMethodsEngine = api;
    global.openAddPaymentMethodModal = openAddModal;
    global.openEditPaymentMethodModal = openEditModal;
    global.openDeletePaymentMethodModal = openDeleteModal;
    global.closeProviderPaymentModal = closeCrudModal;
    global.closeProviderPaymentDeleteModal = closeDeleteModal;
    global.saveProviderPaymentMethod = saveModal;
    global.confirmDeleteProviderPaymentMethod = confirmDeleteModal;
})(window);
