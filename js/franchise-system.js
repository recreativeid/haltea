// ============================================================
// HALTEA FRANCHISE, BELANJA & KEUANGAN TERPADU (3-ROLE SYSTEM)
// Mendukung: Admin (Gudang Pusat), Mitra (Booth), & Kasir
// ============================================================

(function () {
    'use strict';

    // ----- Helpers -----
    const rp = (n) => {
        const val = Math.round(Number(n) || 0);
        const sign = val < 0 ? '-' : '';
        return sign + 'Rp ' + Math.abs(val).toLocaleString('id-ID');
    };
    const todayISO = () => new Date().toISOString().slice(0, 10);
    const esc = (s) => String(s ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));

    // Color guide classes (Standard 3-Color System)
    const CLS_WAJIB = 'bg-amber-50 dark:bg-amber-950/40 border-2 border-amber-400 dark:border-amber-500 text-amber-950 dark:text-amber-100 focus:ring-2 focus:ring-amber-400';
    const CLS_AUTO = 'bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200 font-bold cursor-not-allowed';
    const CLS_EDITABLE = 'bg-sky-50 dark:bg-sky-950/40 border-2 border-sky-400 dark:border-sky-500 text-sky-950 dark:text-sky-100 focus:ring-2 focus:ring-sky-400';

    function renderColorLegend() {
        return `
        <div class="mb-4 p-3 rounded-2xl bg-white/80 dark:bg-gray-900/70 border border-gray-200/80 dark:border-gray-800 flex flex-wrap items-center gap-3 text-[11px] sm:text-xs">
            <span class="font-bold text-gray-600 dark:text-gray-300 flex items-center gap-1.5">
                <i class="fas fa-palette text-red-500"></i> Panduan Warna Kolom:
            </span>
            <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-400 text-amber-900 dark:text-amber-200 font-semibold">
                <span class="w-2.5 h-2.5 rounded-full bg-amber-400"></span> Wajib Diisi Manual
            </span>
            <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-400 text-emerald-800 dark:text-emerald-200 font-semibold">
                <span class="w-2.5 h-2.5 rounded-full bg-emerald-500"></span> Otomatis dari Sistem
            </span>
            <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-sky-50 dark:bg-sky-950/50 border border-sky-400 text-sky-900 dark:text-sky-200 font-semibold">
                <span class="w-2.5 h-2.5 rounded-full bg-sky-500"></span> Saran Otomatis (Bisa Diedit)
            </span>
        </div>`;
    }

    function getRole() {
        return (window.currentUser && window.currentUser.role) || 'kasir';
    }
    function getUser() {
        return window.currentUser || { id: 1, role: 'admin', nama: 'Admin Gudang Pusat' };
    }

    // Local state
    let stateHarga = [];
    let stateOrders = [];
    let stateBelanja = [];
    let stateKeuManual = [];
    let stateMitraUsers = [];
    let notaDraftItems = [];
    let belanjaDraftItems = [];
    let activeHargaTab = 'daftar';
    let activeBelanjaTab = 'utama';
    let activeKeuTab = 'ringkasan';
    let activeKeuPeriod = 'this_month';

    // ----- Data Fetchers -----
    async function fetchHargaFranchise() {
        const res = await apiFetch('/api/franchise/harga');
        stateHarga = res && res.ok ? await res.json() : [];
        return stateHarga;
    }
    async function fetchOrders() {
        const res = await apiFetch('/api/franchise/orders');
        stateOrders = res && res.ok ? await res.json() : [];
        return stateOrders;
    }
    async function fetchBelanja() {
        const res = await apiFetch('/api/belanja');
        stateBelanja = res && res.ok ? await res.json() : [];
        return stateBelanja;
    }
    async function fetchKeuManual() {
        const res = await apiFetch('/api/keuangan/manual');
        stateKeuManual = res && res.ok ? await res.json() : [];
        return stateKeuManual;
    }
    async function fetchMitraUsers() {
        try {
            const res = await apiFetch('/api/users');
            const users = res && res.ok ? await res.json() : [];
            stateMitraUsers = Array.isArray(users) ? users.filter(u => u.role === 'mitra') : [];
        } catch {
            stateMitraUsers = [];
        }
        return stateMitraUsers;
    }

    // Price helper for any packaging (1000g, 500g, 250g, or custom grams)
    function calcHargaKemasan(bahan, beratGram) {
        if (!bahan) return 0;
        const baseGram = Math.max(1, Number(bahan.berat_paket_gram) || 1000);
        const fullPrice = Number(bahan.harga_paket_mitra) || ((Number(bahan.harga_mitra_porsi) || 0) * (Number(bahan.jumlah_porsi) || 22));
        if (beratGram === 1000 && baseGram === 1000) return Math.round(fullPrice);
        if (beratGram === 500 && baseGram === 1000 && bahan.harga_half_kg_calc) return Math.round(Number(bahan.harga_half_kg_calc));
        if (beratGram === 250 && baseGram === 1000 && bahan.harga_quarter_kg_calc) return Math.round(Number(bahan.harga_quarter_kg_calc));
        return Math.round((beratGram / baseGram) * fullPrice);
    }

    function calcBeliKemasan(bahan, beratGram) {
        if (!bahan) return 0;
        const baseGram = Math.max(1, Number(bahan.berat_paket_gram) || 1000);
        const beli = Number(bahan.harga_beli_supplier) || 0;
        return Math.round((beratGram / baseGram) * beli);
    }

    function formatKemasanLabel(gram) {
        const g = Number(gram) || 1000;
        if (g === 1000) return '1 kg (1000 gr)';
        if (g === 500) return '½ kg (500 gr)';
        if (g === 250) return '¼ kg (250 gr)';
        return `Custom (${g} gr)`;
    }

    // ============================================================
    // 1. HALAMAN HARGA & MARGIN FRANCHISE (ADMIN ONLY)
    // ============================================================
    async function loadHargaFranchisePage() {
        const container = document.getElementById('page-harga-franchise');
        if (!container) return;

        if (getRole() !== 'admin') {
            container.innerHTML = `<div class="p-8 text-center text-red-600 font-bold">Halaman ini khusus Admin Gudang Pusat.</div>`;
            return;
        }

        await Promise.all([fetchHargaFranchise(), fetchOrders(), fetchMitraUsers()]);
        renderHargaFranchisePage();
    }

    function renderHargaFranchisePage() {
        const container = document.getElementById('page-harga-franchise');
        if (!container) return;

        const totalBahan = stateHarga.length;
        const avgMarginPorsi = totalBahan
            ? Math.round(stateHarga.reduce((s, b) => s + (Number(b.margin_porsi) || 0), 0) / totalBahan)
            : 0;
        const totalNotaPending = stateOrders.filter(o => o.status_order === 'menunggu').length;
        const totalProfitAll = stateOrders.reduce((s, o) => s + (Number(o.total_profit_stokis) || 0), 0);

        container.innerHTML = `
        <div class="mb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-200/70 dark:border-gray-800 pb-4">
            <div>
                <h1 class="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
                    <i class="fas fa-tags text-red-600"></i>
                    <span>Rincian Harga & Margin Franchise</span>
                    <span class="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-red-100 dark:bg-red-900/40 text-red-600 dark:text-red-300">Khusus Admin</span>
                </h1>
                <p class="text-xs sm:text-sm text-gray-500 dark:text-gray-400 mt-0.5">Pantau harga beli supplier, untung stokis per porsi/paket (1kg, ½kg, ¼kg, Custom gram), dan cetak nota untuk mitra.</p>
            </div>
            <div class="flex flex-wrap gap-2">
                <button onclick="FranchiseApp.switchHargaTab('daftar')" class="px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${activeHargaTab === 'daftar' ? 'bg-red-600 text-white shadow-md shadow-red-500/20' : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-700'}">
                    <i class="fas fa-table mr-1.5"></i>Daftar Harga & Margin
                </button>
                <button onclick="FranchiseApp.switchHargaTab('nota')" class="px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${activeHargaTab === 'nota' ? 'bg-red-600 text-white shadow-md shadow-red-500/20' : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-700'}">
                    <i class="fas fa-receipt"></i>Buat & Cetak Nota Mitra
                    ${totalNotaPending > 0 ? `<span class="px-1.5 py-0.5 text-[10px] rounded-full bg-amber-400 text-amber-950 font-extrabold">${totalNotaPending}</span>` : ''}
                </button>
            </div>
        </div>

        ${renderColorLegend()}

        <!-- KPI Ringkas -->
        <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
            <div class="glass-stat rounded-2xl p-4" style="--accent:#ef4444">
                <p class="text-[11px] font-semibold text-gray-400 uppercase">Total Bahan Franchise</p>
                <h3 class="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white mt-1">${totalBahan} Bahan</h3>
                <p class="text-[10px] text-gray-400">Aktif dijual ke mitra</p>
            </div>
            <div class="glass-stat rounded-2xl p-4" style="--accent:#10b981">
                <p class="text-[11px] font-semibold text-gray-400 uppercase">Rata-rata Untung / Porsi</p>
                <h3 class="text-xl sm:text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">${rp(avgMarginPorsi)}</h3>
                <p class="text-[10px] text-gray-400">Margin bersih stokis</p>
            </div>
            <div class="glass-stat rounded-2xl p-4" style="--accent:#f59e0b">
                <p class="text-[11px] font-semibold text-gray-400 uppercase">Order Mitra Menunggu</p>
                <h3 class="text-xl sm:text-2xl font-bold text-amber-600 dark:text-amber-400 mt-1">${totalNotaPending} Order</h3>
                <p class="text-[10px] text-gray-400">Perlu diproses & cetak nota</p>
            </div>
            <div class="glass-stat rounded-2xl p-4" style="--accent:#3b82f6">
                <p class="text-[11px] font-semibold text-gray-400 uppercase">Total Profit Stokis</p>
                <h3 class="text-xl sm:text-2xl font-bold text-blue-600 dark:text-blue-400 mt-1">${rp(totalProfitAll)}</h3>
                <p class="text-[10px] text-gray-400">Dari seluruh nota mitra</p>
            </div>
        </div>

        <div id="harga-franchise-tab-body">
            ${activeHargaTab === 'daftar' ? renderTabDaftarHarga() : renderTabNotaMitra()}
        </div>`;
    }

    function renderTabDaftarHarga() {
        const rowsHtml = stateHarga.length === 0
            ? `<tr><td colspan="11" class="py-10 text-center text-gray-400">Belum ada data bahan baku franchise. Klik "Tambah Bahan" untuk mulai.</td></tr>`
            : stateHarga.map((b, i) => `
                <tr class="hover:bg-gray-50/70 dark:hover:bg-gray-800/40 transition border-b border-gray-100 dark:border-gray-800">
                    <td class="px-3 py-3 text-center text-gray-400 font-mono text-xs">${i + 1}</td>
                    <td class="px-3 py-3 font-bold text-gray-900 dark:text-white">
                        <div>${esc(b.nama_bahan)}</div>
                        <div class="text-[10px] text-gray-400 font-normal">Paket utama: ${b.berat_paket_gram || 1000} gr</div>
                    </td>
                    <td class="px-3 py-3 text-right font-semibold bg-amber-50/50 dark:bg-amber-950/20 text-amber-900 dark:text-amber-200">${rp(b.harga_beli_supplier)}</td>
                    <td class="px-3 py-3 text-right font-semibold bg-amber-50/50 dark:bg-amber-950/20 text-amber-900 dark:text-amber-200">${rp(b.harga_markup)}</td>
                    <td class="px-3 py-3 text-center font-bold bg-amber-50/50 dark:bg-amber-950/20 text-amber-900 dark:text-amber-200">${b.jumlah_porsi}</td>
                    <td class="px-3 py-3 text-right bg-emerald-50/50 dark:bg-emerald-950/20 text-emerald-800 dark:text-emerald-300 font-semibold">${rp(b.modal_porsi)}</td>
                    <td class="px-3 py-3 text-right font-bold bg-amber-50/50 dark:bg-amber-950/20 text-amber-900 dark:text-amber-200">${rp(b.harga_mitra_porsi)}</td>
                    <td class="px-3 py-3 text-right bg-emerald-50/60 dark:bg-emerald-950/25 text-emerald-700 dark:text-emerald-300 font-extrabold">${rp(b.margin_porsi)}</td>
                    <td class="px-3 py-3 text-right bg-emerald-50/60 dark:bg-emerald-950/25 text-gray-900 dark:text-white font-extrabold">
                        <div>${rp(b.harga_paket_mitra)}</div>
                        <div class="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold">Untung: ${rp(b.total_untung_paket)}</div>
                    </td>
                    <td class="px-3 py-3 text-xs bg-sky-50/50 dark:bg-sky-950/20">
                        <div class="flex flex-col gap-0.5 text-[11px]">
                            <span><b>1 kg:</b> ${rp(b.harga_paket_mitra)}</span>
                            <span><b>½ kg:</b> ${rp(b.harga_half_kg_calc)}</span>
                            <span><b>¼ kg:</b> ${rp(b.harga_quarter_kg_calc)}</span>
                        </div>
                    </td>
                    <td class="px-3 py-3 text-center whitespace-nowrap">
                        <button onclick="FranchiseApp.openHargaModal(${b.id})" class="px-2.5 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 hover:bg-blue-100 font-bold text-xs mr-1 cursor-pointer" title="Edit">
                            <i class="fas fa-pen"></i>
                        </button>
                        <button onclick="FranchiseApp.deleteHarga(${b.id}, '${esc(b.nama_bahan)}')" class="px-2.5 py-1.5 rounded-xl bg-red-50 dark:bg-red-900/30 text-red-600 dark:text-red-400 hover:bg-red-100 font-bold text-xs cursor-pointer" title="Hapus">
                            <i class="fas fa-trash"></i>
                        </button>
                    </td>
                </tr>
            `).join('');

        return `
        <div class="glass-table rounded-3xl overflow-hidden border border-gray-200/80 dark:border-gray-800 mb-5">
            <div class="p-4 border-b border-gray-100 dark:border-gray-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <h3 class="font-bold text-gray-900 dark:text-white text-sm">Tabel Rincian Harga Bahan Baku Franchise</h3>
                    <p class="text-[11px] text-gray-500">Kolom kuning = input Anda, kolom hijau = dihitung otomatis sistem, kolom biru = pecahan kemasan otomatis (bisa diedit).</p>
                </div>
                <button onclick="FranchiseApp.openHargaModal(null)" class="bg-red-600 hover:bg-red-700 text-white font-bold px-4 py-2 rounded-xl text-xs flex items-center gap-1.5 shadow-md shadow-red-500/20 cursor-pointer self-start sm:self-auto">
                    <i class="fas fa-plus"></i> Tambah Bahan Baku
                </button>
            </div>
            <div class="overflow-x-auto">
                <table class="w-full text-xs">
                    <thead>
                        <tr class="text-[11px] uppercase text-gray-600 dark:text-gray-300 bg-gray-50 dark:bg-gray-800/60 border-b border-gray-200 dark:border-gray-700">
                            <th class="px-3 py-3 text-center w-10">No</th>
                            <th class="px-3 py-3 text-left">Bahan Baku</th>
                            <th class="px-3 py-3 text-right bg-amber-100/70 dark:bg-amber-900/30">Beli Supplier</th>
                            <th class="px-3 py-3 text-right bg-amber-100/70 dark:bg-amber-900/30">Harga Markup</th>
                            <th class="px-3 py-3 text-center bg-amber-100/70 dark:bg-amber-900/30">Isi Porsi</th>
                            <th class="px-3 py-3 text-right bg-emerald-100/70 dark:bg-emerald-900/30">Modal / Porsi</th>
                            <th class="px-3 py-3 text-right bg-amber-100/70 dark:bg-amber-900/30">Harga Mitra / Porsi</th>
                            <th class="px-3 py-3 text-right bg-emerald-100/70 dark:bg-emerald-900/30">Untung / Porsi</th>
                            <th class="px-3 py-3 text-right bg-emerald-100/70 dark:bg-emerald-900/30">Harga Paket Mitra</th>
                            <th class="px-3 py-3 text-left bg-sky-100/70 dark:bg-sky-900/30">Kemasan (1kg / ½ / ¼)</th>
                            <th class="px-3 py-3 text-center">Aksi</th>
                        </tr>
                    </thead>
                    <tbody>${rowsHtml}</tbody>
                </table>
            </div>
        </div>

        <!-- Kalkulator Cepat Custom Gram -->
        <div class="glass-stat rounded-3xl p-4 sm:p-5 border border-sky-200 dark:border-sky-900/50">
            <div class="flex items-center gap-2 mb-3">
                <i class="fas fa-calculator text-sky-600"></i>
                <h3 class="font-bold text-sm text-gray-900 dark:text-white">Simulasi Cepat Kemasan (1 kg, ½ kg, ¼ kg, atau Custom Gram)</h3>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                <div>
                    <label class="block text-[11px] font-bold text-gray-600 dark:text-gray-300 mb-1">Pilih Bahan Baku</label>
                    <select id="sim-bahan-id" onchange="FranchiseApp.updateSimulasiGram()" class="w-full rounded-xl px-3 py-2 text-xs font-semibold ${CLS_WAJIB}">
                        ${stateHarga.map(b => `<option value="${b.id}">${esc(b.nama_bahan)}</option>`).join('')}
                    </select>
                </div>
                <div>
                    <label class="block text-[11px] font-bold text-gray-600 dark:text-gray-300 mb-1">Berat Custom (Gram)</label>
                    <div class="flex gap-1.5">
                        <input type="number" id="sim-gram-input" value="500" min="1" oninput="FranchiseApp.updateSimulasiGram()" class="w-full rounded-xl px-3 py-2 text-xs font-bold ${CLS_WAJIB}">
                    </div>
                    <div class="flex gap-1 mt-1.5">
                        <button type="button" onclick="FranchiseApp.setSimGram(1000)" class="px-2 py-0.5 rounded-lg bg-sky-100 dark:bg-sky-900/40 text-sky-700 dark:text-sky-300 text-[10px] font-bold cursor-pointer">1 kg</button>
                        <button type="button" onclick="FranchiseApp.setSimGram(500)" class="px-2 py-0.5 rounded-lg bg-sky-100 dark:bg-sky-900/40 text-sky-700 dark:text-sky-300 text-[10px] font-bold cursor-pointer">½ kg</button>
                        <button type="button" onclick="FranchiseApp.setSimGram(250)" class="px-2 py-0.5 rounded-lg bg-sky-100 dark:bg-sky-900/40 text-sky-700 dark:text-sky-300 text-[10px] font-bold cursor-pointer">¼ kg</button>
                        <button type="button" onclick="FranchiseApp.setSimGram(300)" class="px-2 py-0.5 rounded-lg bg-sky-100 dark:bg-sky-900/40 text-sky-700 dark:text-sky-300 text-[10px] font-bold cursor-pointer">300 gr</button>
                    </div>
                </div>
                <div>
                    <label class="block text-[11px] font-bold text-gray-600 dark:text-gray-300 mb-1">Harga Jual ke Mitra (Otomatis)</label>
                    <div id="sim-harga-mitra" class="w-full rounded-xl px-3 py-2 text-sm ${CLS_AUTO}">Rp 0</div>
                </div>
                <div>
                    <label class="block text-[11px] font-bold text-gray-600 dark:text-gray-300 mb-1">Estimasi Untung Stokis (Otomatis)</label>
                    <div id="sim-untung-stokis" class="w-full rounded-xl px-3 py-2 text-sm ${CLS_AUTO}">Rp 0</div>
                </div>
            </div>
        </div>`;
    }

    function updateSimulasiGram() {
        const id = document.getElementById('sim-bahan-id')?.value;
        const gram = Number(document.getElementById('sim-gram-input')?.value) || 0;
        const bahan = stateHarga.find(b => String(b.id) === String(id)) || stateHarga[0];
        if (!bahan) return;
        const hargaMitra = calcHargaKemasan(bahan, gram);
        const modalBeli = calcBeliKemasan(bahan, gram);
        const untung = hargaMitra - modalBeli;
        const estPorsi = Math.round(((gram / (bahan.berat_paket_gram || 1000)) * (bahan.jumlah_porsi || 22)) * 10) / 10;
        const elHarga = document.getElementById('sim-harga-mitra');
        const elUntung = document.getElementById('sim-untung-stokis');
        if (elHarga) elHarga.textContent = `${rp(hargaMitra)} (±${estPorsi} porsi)`;
        if (elUntung) elUntung.textContent = rp(untung);
    }

    // ----- Modal Tambah / Edit Harga Bahan Franchise -----
    function openHargaModal(id) {
        const b = id ? stateHarga.find(x => String(x.id) === String(id)) : null;
        let modal = document.getElementById('modal-franchise-harga');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'modal-franchise-harga';
            modal.className = 'fixed inset-0 bg-black/60 modal-backdrop z-50 flex items-center justify-center p-4 hidden';
            document.body.appendChild(modal);
        }

        modal.innerHTML = `
        <div class="glass-modal rounded-3xl w-full max-w-2xl max-h-[92vh] overflow-y-auto p-5 sm:p-6">
            <div class="flex items-center justify-between pb-3 border-b border-gray-200 dark:border-gray-800 mb-4">
                <div>
                    <h3 class="font-bold text-base sm:text-lg text-gray-900 dark:text-white">${b ? 'Edit' : 'Tambah'} Harga Bahan Baku Franchise</h3>
                    <p class="text-[11px] text-gray-500">Isi kotak kuning — kotak hijau akan terhitung otomatis!</p>
                </div>
                <button onclick="document.getElementById('modal-franchise-harga').classList.add('hidden')" class="w-8 h-8 rounded-xl bg-gray-100 dark:bg-gray-800 text-gray-500 flex items-center justify-center cursor-pointer"><i class="fas fa-times"></i></button>
            </div>
            <form onsubmit="FranchiseApp.saveHargaForm(event)" class="space-y-4">
                <input type="hidden" id="fh-id" value="${b ? b.id : ''}">
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                        <label class="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">Nama Bahan Baku *</label>
                        <input type="text" id="fh-nama" required value="${b ? esc(b.nama_bahan) : ''}" placeholder="Contoh: Dark Choco" class="w-full rounded-xl px-3.5 py-2 text-sm font-semibold ${CLS_WAJIB}">
                    </div>
                    <div>
                        <label class="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">Berat 1 Paket Utama (gram) *</label>
                        <input type="number" id="fh-berat" required min="1" value="${b ? (b.berat_paket_gram || 1000) : 1000}" oninput="FranchiseApp.previewHargaModal()" class="w-full rounded-xl px-3.5 py-2 text-sm font-semibold ${CLS_WAJIB}">
                    </div>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                        <label class="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">Harga Beli Supplier (Rp) *</label>
                        <input type="number" id="fh-beli" required min="0" value="${b ? b.harga_beli_supplier : ''}" placeholder="78000" oninput="FranchiseApp.previewHargaModal()" class="w-full rounded-xl px-3.5 py-2 text-sm font-semibold ${CLS_WAJIB}">
                    </div>
                    <div>
                        <label class="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">Harga Markup / Dasar (Rp) *</label>
                        <input type="number" id="fh-markup" required min="0" value="${b ? b.harga_markup : ''}" placeholder="80000" oninput="FranchiseApp.previewHargaModal()" class="w-full rounded-xl px-3.5 py-2 text-sm font-semibold ${CLS_WAJIB}">
                    </div>
                    <div>
                        <label class="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">Jumlah Porsi per Paket *</label>
                        <input type="number" id="fh-porsi" required min="1" value="${b ? b.jumlah_porsi : 22}" oninput="FranchiseApp.previewHargaModal()" class="w-full rounded-xl px-3.5 py-2 text-sm font-semibold ${CLS_WAJIB}">
                    </div>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                        <label class="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">Harga Jual Mitra per Porsi (Rp) *</label>
                        <input type="number" id="fh-mitra-porsi" required min="0" value="${b ? b.harga_mitra_porsi : ''}" placeholder="4000" oninput="FranchiseApp.previewHargaModal()" class="w-full rounded-xl px-3.5 py-2 text-sm font-bold ${CLS_WAJIB}">
                    </div>
                    <div>
                        <label class="block text-xs font-bold text-emerald-700 dark:text-emerald-300 mb-1">Modal per Porsi (Otomatis)</label>
                        <input type="text" id="fh-prev-modal-porsi" readonly class="w-full rounded-xl px-3.5 py-2 text-sm ${CLS_AUTO}">
                    </div>
                </div>

                <!-- Live Preview Otomatis -->
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800">
                    <div>
                        <span class="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-300">Untung Stokis / Porsi</span>
                        <div id="fh-prev-margin-porsi" class="text-base font-extrabold text-emerald-700 dark:text-emerald-300">Rp 0</div>
                    </div>
                    <div>
                        <span class="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-300">Total Harga Paket Mitra (1 kg)</span>
                        <div id="fh-prev-paket-mitra" class="text-base font-extrabold text-gray-900 dark:text-white">Rp 0</div>
                    </div>
                    <div>
                        <span class="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-300">Total Untung / Paket (dr Supplier)</span>
                        <div id="fh-prev-untung-paket" class="text-base font-extrabold text-emerald-600 dark:text-emerald-400">Rp 0</div>
                    </div>
                </div>

                <!-- Pecahan Kemasan (Biru - Opsional Edit) -->
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                        <label class="block text-xs font-bold text-sky-700 dark:text-sky-300 mb-1">Harga ½ kg / 500gr (Kosongkan = otomatis 50%)</label>
                        <input type="number" id="fh-half" min="0" value="${b && b.harga_half_kg != null ? b.harga_half_kg : ''}" placeholder="Otomatis 50% harga paket" class="w-full rounded-xl px-3.5 py-2 text-sm font-semibold ${CLS_EDITABLE}">
                    </div>
                    <div>
                        <label class="block text-xs font-bold text-sky-700 dark:text-sky-300 mb-1">Harga ¼ kg / 250gr (Kosongkan = otomatis 25%)</label>
                        <input type="number" id="fh-quarter" min="0" value="${b && b.harga_quarter_kg != null ? b.harga_quarter_kg : ''}" placeholder="Otomatis 25% harga paket" class="w-full rounded-xl px-3.5 py-2 text-sm font-semibold ${CLS_EDITABLE}">
                    </div>
                </div>

                <div class="flex justify-end gap-2 pt-2">
                    <button type="button" onclick="document.getElementById('modal-franchise-harga').classList.add('hidden')" class="px-4 py-2 rounded-xl text-xs font-semibold text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 cursor-pointer">Batal</button>
                    <button type="submit" class="bg-red-600 hover:bg-red-700 text-white font-bold px-5 py-2.5 rounded-xl text-xs shadow-md shadow-red-500/20 cursor-pointer">
                        <i class="fas fa-save mr-1"></i> Simpan Harga Bahan
                    </button>
                </div>
            </form>
        </div>`;

        modal.classList.remove('hidden');
        previewHargaModal();
    }

    function previewHargaModal() {
        const beli = Number(document.getElementById('fh-beli')?.value) || 0;
        const markup = Number(document.getElementById('fh-markup')?.value) || beli;
        const porsi = Math.max(1, Number(document.getElementById('fh-porsi')?.value) || 1);
        const mitraPorsi = Number(document.getElementById('fh-mitra-porsi')?.value) || 0;

        const modalPorsi = markup / porsi;
        const marginPorsi = mitraPorsi - modalPorsi;
        const paketMitra = mitraPorsi * porsi;
        const untungPaket = paketMitra - beli;

        const elModal = document.getElementById('fh-prev-modal-porsi');
        const elMargin = document.getElementById('fh-prev-margin-porsi');
        const elPaket = document.getElementById('fh-prev-paket-mitra');
        const elUntung = document.getElementById('fh-prev-untung-paket');
        if (elModal) elModal.value = rp(modalPorsi);
        if (elMargin) elMargin.textContent = rp(marginPorsi);
        if (elPaket) elPaket.textContent = rp(paketMitra);
        if (elUntung) elUntung.textContent = rp(untungPaket);
    }

    async function saveHargaForm(e) {
        e.preventDefault();
        const id = document.getElementById('fh-id').value;
        const payload = {
            nama_bahan: document.getElementById('fh-nama').value.trim(),
            berat_paket_gram: Number(document.getElementById('fh-berat').value) || 1000,
            harga_beli_supplier: Number(document.getElementById('fh-beli').value) || 0,
            harga_markup: Number(document.getElementById('fh-markup').value) || 0,
            jumlah_porsi: Number(document.getElementById('fh-porsi').value) || 22,
            harga_mitra_porsi: Number(document.getElementById('fh-mitra-porsi').value) || 0,
            harga_half_kg: document.getElementById('fh-half').value !== '' ? Number(document.getElementById('fh-half').value) : null,
            harga_quarter_kg: document.getElementById('fh-quarter').value !== '' ? Number(document.getElementById('fh-quarter').value) : null
        };

        const url = id ? `/api/franchise/harga/${id}` : '/api/franchise/harga';
        const method = id ? 'PUT' : 'POST';
        const res = await apiFetch(url, {
            method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        if (res && res.ok) {
            document.getElementById('modal-franchise-harga').classList.add('hidden');
            showToast('Harga bahan baku franchise berhasil disimpan!', 'success');
            await fetchHargaFranchise();
            renderHargaFranchisePage();
            updateSimulasiGram();
        } else {
            showToast('Gagal menyimpan harga bahan baku', 'error');
        }
    }

    async function deleteHarga(id, nama) {
        if (!confirm(`Hapus bahan "${nama}" dari daftar harga franchise?`)) return;
        const res = await apiFetch(`/api/franchise/harga/${id}`, { method: 'DELETE' });
        if (res && res.ok) {
            showToast(`"${nama}" dihapus.`, 'success');
            await fetchHargaFranchise();
            renderHargaFranchisePage();
        }
    }

    // ----- Tab B: Buat & Cetak Nota Mitra -----
    function renderTabNotaMitra() {
        const mitraOptions = stateMitraUsers.map(m => `<option value="${m.id}" data-nama="${esc(m.nama_booth || m.nama)}">${esc(m.nama_booth || m.nama)} (${esc(m.username)})</option>`).join('');
        const totalDraft = notaDraftItems.reduce((s, it) => s + (it.harga_satuan_mitra * it.qty), 0);

        const draftRows = notaDraftItems.length === 0
            ? `<tr><td colspan="6" class="py-6 text-center text-gray-400 text-xs">Belum ada item di nota. Klik tombol "+ Tambah Bahan" di atas.</td></tr>`
            : notaDraftItems.map((it, idx) => `
                <tr class="border-b border-gray-100 dark:border-gray-800">
                    <td class="px-3 py-2 font-bold text-gray-900 dark:text-white">${esc(it.nama_bahan)}</td>
                    <td class="px-3 py-2 text-xs">
                        <span class="px-2 py-0.5 rounded-lg bg-sky-100 dark:bg-sky-900/40 text-sky-800 dark:text-sky-200 font-semibold">${esc(it.kemasan_label)}</span>
                    </td>
                    <td class="px-3 py-2 text-center">
                        <input type="number" min="1" value="${it.qty}" onchange="FranchiseApp.updateNotaDraftQty(${idx}, this.value)" class="w-16 text-center rounded-lg px-2 py-1 text-xs font-bold ${CLS_WAJIB}">
                    </td>
                    <td class="px-3 py-2 text-right">
                        <input type="number" min="0" value="${it.harga_satuan_mitra}" onchange="FranchiseApp.updateNotaDraftPrice(${idx}, this.value)" class="w-28 text-right rounded-lg px-2 py-1 text-xs font-bold ${CLS_EDITABLE}">
                    </td>
                    <td class="px-3 py-2 text-right font-extrabold text-emerald-700 dark:text-emerald-300">${rp(it.harga_satuan_mitra * it.qty)}</td>
                    <td class="px-3 py-2 text-center">
                        <button type="button" onclick="FranchiseApp.removeNotaDraft(${idx})" class="text-red-500 hover:text-red-700 cursor-pointer"><i class="fas fa-times"></i></button>
                    </td>
                </tr>`).join('');

        const historyRows = stateOrders.length === 0
            ? `<tr><td colspan="8" class="py-8 text-center text-gray-400">Belum ada nota / order mitra.</td></tr>`
            : stateOrders.map(o => `
                <tr class="border-b border-gray-100 dark:border-gray-800 hover:bg-gray-50/50 dark:hover:bg-gray-800/30">
                    <td class="px-3 py-2.5 font-mono font-bold text-xs text-gray-900 dark:text-white">${esc(o.no_nota)}</td>
                    <td class="px-3 py-2.5 text-xs text-gray-500">${esc(o.tanggal)}</td>
                    <td class="px-3 py-2.5 font-bold text-xs text-gray-900 dark:text-white">${esc(o.nama_mitra)}</td>
                    <td class="px-3 py-2.5 text-xs text-gray-600 dark:text-gray-300">${(o.items || []).map(x => `${esc(x.nama_bahan)} (${esc(x.kemasan_label)} ×${x.qty})`).join(', ')}</td>
                    <td class="px-3 py-2.5 text-right font-extrabold text-gray-900 dark:text-white">${rp(o.total_mitra)}</td>
                    <td class="px-3 py-2.5 text-right font-bold text-emerald-600 dark:text-emerald-400">${rp(o.total_profit_stokis || 0)}</td>
                    <td class="px-3 py-2.5 text-center">
                        <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${o.status_bayar === 'lunas' ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300' : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'}">
                            ${o.status_bayar === 'lunas' ? 'LUNAS' : 'BELUM LUNAS'}
                        </span>
                    </td>
                    <td class="px-3 py-2.5 text-center whitespace-nowrap">
                        <button onclick="FranchiseApp.printNota(${o.id})" class="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold mr-1 cursor-pointer"><i class="fas fa-print mr-1"></i>Nota</button>
                        ${o.status_bayar !== 'lunas' ? `<button onclick="FranchiseApp.markOrderLunas(${o.id})" class="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer">Lunasi</button>` : ''}
                    </td>
                </tr>`).join('');

        return `
        <div class="glass-stat rounded-3xl p-4 sm:p-5 border border-gray-200/80 dark:border-gray-800 mb-5">
            <h3 class="font-bold text-sm sm:text-base text-gray-900 dark:text-white mb-3 flex items-center gap-2">
                <i class="fas fa-file-invoice text-red-600"></i> Form Buat Nota Permintaan Mitra
            </h3>
            <div class="grid grid-cols-1 sm:grid-cols-4 gap-3 mb-4">
                <div>
                    <label class="block text-[11px] font-bold text-gray-600 dark:text-gray-300 mb-1">Pilih Mitra *</label>
                    <select id="nota-mitra-select" onchange="FranchiseApp.onSelectMitraNota()" class="w-full rounded-xl px-3 py-2 text-xs font-semibold ${CLS_WAJIB}">
                        <option value="">-- Ketik Nama Mitra Manual --</option>
                        ${mitraOptions}
                    </select>
                </div>
                <div>
                    <label class="block text-[11px] font-bold text-gray-600 dark:text-gray-300 mb-1">Nama Mitra / Booth *</label>
                    <input type="text" id="nota-mitra-nama" placeholder="Contoh: Mitra Booth Pusat" class="w-full rounded-xl px-3 py-2 text-xs font-semibold ${CLS_WAJIB}">
                </div>
                <div>
                    <label class="block text-[11px] font-bold text-gray-600 dark:text-gray-300 mb-1">Tanggal Nota *</label>
                    <input type="date" id="nota-tanggal" value="${todayISO()}" class="w-full rounded-xl px-3 py-2 text-xs font-semibold ${CLS_WAJIB}">
                </div>
                <div>
                    <label class="block text-[11px] font-bold text-gray-600 dark:text-gray-300 mb-1">Status Pembayaran *</label>
                    <select id="nota-status-bayar" class="w-full rounded-xl px-3 py-2 text-xs font-bold ${CLS_WAJIB}">
                        <option value="lunas">Lunas (Langsung Masuk Kas)</option>
                        <option value="belum_lunas">Belum Lunas / Tempo</option>
                    </select>
                </div>
            </div>

            <!-- Bar Tambah Item Bahan & Pilihan Kemasan -->
            <div class="p-3.5 rounded-2xl bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 mb-4">
                <div class="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                    <div class="sm:col-span-4">
                        <label class="block text-[11px] font-bold text-gray-600 dark:text-gray-300 mb-1">Pilih Bahan Baku</label>
                        <select id="nota-add-bahan" class="w-full rounded-xl px-3 py-2 text-xs font-semibold ${CLS_WAJIB}">
                            ${stateHarga.map(b => `<option value="${b.id}">${esc(b.nama_bahan)} (1kg: ${rp(b.harga_paket_mitra)})</option>`).join('')}
                        </select>
                    </div>
                    <div class="sm:col-span-4">
                        <label class="block text-[11px] font-bold text-gray-600 dark:text-gray-300 mb-1">Kemasan (1kg / ½kg / ¼kg / Custom Gram)</label>
                        <div class="flex gap-1.5">
                            <select id="nota-add-kemasan" onchange="FranchiseApp.toggleCustomGram('nota')" class="w-full rounded-xl px-2.5 py-2 text-xs font-bold ${CLS_EDITABLE}">
                                <option value="1000">1 kg (1000 gr)</option>
                                <option value="500">½ kg (500 gr)</option>
                                <option value="250">¼ kg (250 gr)</option>
                                <option value="custom">Custom (Gram)...</option>
                            </select>
                            <input type="number" id="nota-add-custom-gram" placeholder="gr" min="1" value="300" class="hidden w-24 rounded-xl px-2.5 py-2 text-xs font-bold ${CLS_WAJIB}">
                        </div>
                    </div>
                    <div class="sm:col-span-2">
                        <label class="block text-[11px] font-bold text-gray-600 dark:text-gray-300 mb-1">Jumlah (Qty)</label>
                        <input type="number" id="nota-add-qty" value="1" min="1" class="w-full rounded-xl px-3 py-2 text-xs font-bold text-center ${CLS_WAJIB}">
                    </div>
                    <div class="sm:col-span-2">
                        <button type="button" onclick="FranchiseApp.addNotaDraftItem()" class="w-full bg-red-600 hover:bg-red-700 text-white font-bold py-2 px-3 rounded-xl text-xs cursor-pointer shadow-sm">
                            <i class="fas fa-plus mr-1"></i> Tambah
                        </button>
                    </div>
                </div>
            </div>

            <div class="overflow-x-auto mb-4">
                <table class="w-full text-xs">
                    <thead>
                        <tr class="bg-gray-50 dark:bg-gray-800/50 text-gray-500 uppercase text-[11px]">
                            <th class="px-3 py-2 text-left">Bahan Baku</th>
                            <th class="px-3 py-2 text-left">Kemasan</th>
                            <th class="px-3 py-2 text-center">Qty</th>
                            <th class="px-3 py-2 text-right">Harga Mitra (Bisa Edit)</th>
                            <th class="px-3 py-2 text-right">Subtotal (Otomatis)</th>
                            <th class="px-3 py-2 text-center w-10"></th>
                        </tr>
                    </thead>
                    <tbody>${draftRows}</tbody>
                </table>
            </div>

            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-gray-200 dark:border-gray-800">
                <div class="flex items-center gap-2">
                    <span class="text-xs font-bold text-gray-500 uppercase">Total Tagihan Mitra:</span>
                    <span class="text-xl font-extrabold text-emerald-600 dark:text-emerald-400">${rp(totalDraft)}</span>
                </div>
                <button type="button" onclick="FranchiseApp.submitNotaMitra()" class="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-5 py-2.5 rounded-xl text-xs flex items-center justify-center gap-2 shadow-md cursor-pointer">
                    <i class="fas fa-print"></i> Simpan & Cetak Nota Mitra
                </button>
            </div>
        </div>

        <!-- Riwayat Nota Mitra -->
        <div class="glass-table rounded-3xl overflow-hidden border border-gray-200/80 dark:border-gray-800">
            <div class="p-4 border-b border-gray-100 dark:border-gray-800">
                <h3 class="font-bold text-sm text-gray-900 dark:text-white">Riwayat Nota & Permintaan Mitra</h3>
            </div>
            <div class="overflow-x-auto">
                <table class="w-full text-xs">
                    <thead>
                        <tr class="bg-gray-50 dark:bg-gray-800/50 text-gray-500 uppercase text-[11px]">
                            <th class="px-3 py-2.5 text-left">No. Nota</th>
                            <th class="px-3 py-2.5 text-left">Tanggal</th>
                            <th class="px-3 py-2.5 text-left">Mitra</th>
                            <th class="px-3 py-2.5 text-left">Rincian Item</th>
                            <th class="px-3 py-2.5 text-right">Total Nota</th>
                            <th class="px-3 py-2.5 text-right">Profit Stokis</th>
                            <th class="px-3 py-2.5 text-center">Bayar</th>
                            <th class="px-3 py-2.5 text-center">Aksi</th>
                        </tr>
                    </thead>
                    <tbody>${historyRows}</tbody>
                </table>
            </div>
        </div>`;
    }

    function toggleCustomGram(prefix) {
        const sel = document.getElementById(`${prefix}-add-kemasan`);
        const inp = document.getElementById(`${prefix}-add-custom-gram`);
        if (!sel || !inp) return;
        if (sel.value === 'custom') inp.classList.remove('hidden');
        else inp.classList.add('hidden');
    }

    function addNotaDraftItem() {
        const bahanId = document.getElementById('nota-add-bahan')?.value;
        const kemVal = document.getElementById('nota-add-kemasan')?.value;
        const customGram = Number(document.getElementById('nota-add-custom-gram')?.value) || 300;
        const qty = Math.max(1, Number(document.getElementById('nota-add-qty')?.value) || 1);
        const bahan = stateHarga.find(b => String(b.id) === String(bahanId));
        if (!bahan) return showToast('Tambahkan data harga bahan baku terlebih dahulu.', 'warn');

        const beratGram = kemVal === 'custom' ? Math.max(1, customGram) : Number(kemVal);
        const hargaSatuan = calcHargaKemasan(bahan, beratGram);

        notaDraftItems.push({
            bahan_id: bahan.id,
            nama_bahan: bahan.nama_bahan,
            berat_gram: beratGram,
            kemasan_label: formatKemasanLabel(beratGram),
            qty,
            harga_satuan_mitra: hargaSatuan
        });
        renderHargaFranchisePage();
    }

    async function submitNotaMitra() {
        if (notaDraftItems.length === 0) return showToast('Tambahkan minimal 1 bahan ke nota.', 'warn');
        const sel = document.getElementById('nota-mitra-select');
        const namaMitra = (document.getElementById('nota-mitra-nama')?.value || '').trim();
        if (!namaMitra) return showToast('Isi nama Mitra / Booth tujuan nota.', 'warn');

        const payload = {
            tanggal: document.getElementById('nota-tanggal')?.value || todayISO(),
            mitra_id: sel?.value ? Number(sel.value) : null,
            nama_mitra: namaMitra,
            status_order: 'selesai',
            status_bayar: document.getElementById('nota-status-bayar')?.value || 'lunas',
            items: notaDraftItems
        };

        const res = await apiFetch('/api/franchise/orders', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        if (res && res.ok) {
            const data = await res.json();
            notaDraftItems = [];
            showToast(`Nota ${data.no_nota} berhasil dibuat!`, 'success');
            await fetchOrders();
            renderHargaFranchisePage();
            printNota(data.id);
        } else {
            showToast('Gagal menyimpan nota mitra', 'error');
        }
    }

    function printNota(orderId) {
        const order = stateOrders.find(o => String(o.id) === String(orderId));
        if (!order) return;

        // Clean customer-facing invoice (NO supplier price, NO stockist margin!)
        const itemsHtml = (order.items || []).map((it, idx) => `
            <tr style="border-bottom:1px dashed #d1d5db;">
                <td style="padding:8px 6px;">${idx + 1}. ${esc(it.nama_bahan)}<br><small style="color:#6b7280;">Kemasan: ${esc(it.kemasan_label)}</small></td>
                <td style="padding:8px 6px; text-align:center;">${it.qty}</td>
                <td style="padding:8px 6px; text-align:right;">${rp(it.harga_satuan_mitra)}</td>
                <td style="padding:8px 6px; text-align:right; font-weight:700;">${rp(it.subtotal_mitra)}</td>
            </tr>`).join('');

        const waText = `*NOTA PERMINTAAN BAHAN BAKU HALTEA*%0A` +
            `No. Nota: ${order.no_nota}%0A` +
            `Tanggal: ${order.tanggal}%0A` +
            `Mitra: ${order.nama_mitra}%0A` +
            `Status: ${order.status_bayar === 'lunas' ? 'LUNAS' : 'BELUM LUNAS'}%0A` +
            `------------------------%0A` +
            (order.items || []).map(it => `- ${it.nama_bahan} (${it.kemasan_label}) x${it.qty} = ${rp(it.subtotal_mitra)}`).join('%0A') +
            `%0A------------------------%0A` +
            `*TOTAL TAGIHAN: ${rp(order.total_mitra)}*%0A` +
            `Terima kasih telah bermitra dengan HALTEA!`;

        let modal = document.getElementById('modal-print-nota-mitra');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'modal-print-nota-mitra';
            modal.className = 'fixed inset-0 bg-black/70 modal-backdrop z-50 flex items-center justify-center p-4';
            document.body.appendChild(modal);
        }

        modal.innerHTML = `
        <div class="bg-white text-gray-900 rounded-3xl w-full max-w-lg max-h-[92vh] overflow-y-auto p-6 shadow-2xl">
            <div id="printable-nota-area">
                <div style="text-align:center; border-bottom:2px solid #dc2626; padding-bottom:12px; margin-bottom:14px;">
                    <h2 style="font-size:20px; font-weight:800; color:#dc2626; margin:0;">HALTEA INDONESIA</h2>
                    <p style="font-size:11px; color:#6b7280; margin:2px 0 0;">NOTA PERMINTAAN BAHAN BAKU MITRA FRANCHISE</p>
                </div>
                <div style="display:flex; justify-content:space-between; font-size:12px; margin-bottom:14px;">
                    <div>
                        <div><strong>No. Nota:</strong> ${esc(order.no_nota)}</div>
                        <div><strong>Tanggal:</strong> ${esc(order.tanggal)}</div>
                    </div>
                    <div style="text-align:right;">
                        <div><strong>Mitra:</strong> ${esc(order.nama_mitra)}</div>
                        <div><strong>Status:</strong> <span style="color:${order.status_bayar === 'lunas' ? '#059669' : '#d97706'}; font-weight:700;">${order.status_bayar === 'lunas' ? 'LUNAS' : 'BELUM LUNAS'}</span></div>
                    </div>
                </div>
                <table style="width:100%; border-collapse:collapse; font-size:12px; margin-bottom:14px;">
                    <thead>
                        <tr style="background:#f3f4f6; text-transform:uppercase; font-size:10px;">
                            <th style="padding:8px 6px; text-align:left;">Bahan & Kemasan</th>
                            <th style="padding:8px 6px; text-align:center;">Qty</th>
                            <th style="padding:8px 6px; text-align:right;">Harga</th>
                            <th style="padding:8px 6px; text-align:right;">Subtotal</th>
                        </tr>
                    </thead>
                    <tbody>${itemsHtml}</tbody>
                </table>
                <div style="display:flex; justify-content:space-between; align-items:center; padding:12px; background:#fef2f2; border-radius:12px; border:1px solid #fecaca;">
                    <span style="font-size:13px; font-weight:700; color:#991b1b;">TOTAL TAGIHAN</span>
                    <span style="font-size:18px; font-weight:800; color:#dc2626;">${rp(order.total_mitra)}</span>
                </div>
                <p style="text-align:center; font-size:10px; color:#9ca3af; margin-top:14px;">Terima kasih atas pesanan Anda — HALTEA Gudang Pusat</p>
            </div>
            <div class="flex flex-wrap justify-end gap-2 mt-5 pt-4 border-t border-gray-200">
                <button onclick="document.getElementById('modal-print-nota-mitra').classList.add('hidden')" class="px-4 py-2 rounded-xl text-xs font-semibold text-gray-600 hover:bg-gray-100 cursor-pointer">Tutup</button>
                <a href="https://wa.me/?text=${waText}" target="_blank" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5">
                    <i class="fab fa-whatsapp"></i> Kirim via WA
                </a>
                <button onclick="FranchiseApp.doPrintNotaWindow()" class="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer">
                    <i class="fas fa-print"></i> Cetak / Simpan PDF
                </button>
            </div>
        </div>`;
        modal.classList.remove('hidden');
    }

    function doPrintNotaWindow() {
        const html = document.getElementById('printable-nota-area')?.innerHTML || '';
        const w = window.open('', '_blank', 'width=600,height=750');
        if (!w) return window.print();
        w.document.write(`<html><head><title>Nota Mitra HALTEA</title><style>body{font-family:Arial,sans-serif;padding:24px;color:#111;}</style></head><body>${html}<script>window.onload=function(){window.print();}</script></body></html>`);
        w.document.close();
    }

    async function markOrderLunas(id) {
        const res = await apiFetch(`/api/franchise/orders/${id}/status`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status_order: 'selesai', status_bayar: 'lunas' })
        });
        if (res && res.ok) {
            showToast('Status nota diperbarui menjadi LUNAS & masuk Laporan Keuangan!', 'success');
            await fetchOrders();
            if (window.currentPageId === 'harga_franchise') renderHargaFranchisePage();
            if (window.currentPageId === 'belanja_bahan') renderBelanjaPage();
            if (window.currentPageId === 'laporan_keuangan') renderKeuanganPage();
        }
    }

    // ============================================================
    // 2. HALAMAN BELANJA & ORDER BAHAN (ADMIN & MITRA)
    // ============================================================
    async function loadBelanjaPage() {
        const container = document.getElementById('page-belanja-bahan');
        if (!container) return;
        await Promise.all([fetchHargaFranchise(), fetchOrders(), fetchBelanja()]);
        renderBelanjaPage();
    }

    function renderBelanjaPage() {
        const container = document.getElementById('page-belanja-bahan');
        if (!container) return;
        const isAdmin = getRole() === 'admin';
        const pendingOrders = stateOrders.filter(o => o.status_order === 'menunggu');

        container.innerHTML = `
        <div class="mb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-200/70 dark:border-gray-800 pb-4">
            <div>
                <h1 class="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
                    <i class="fas fa-cart-flatbed text-red-600"></i>
                    <span>${isAdmin ? 'Belanja Supplier & Order Masuk Mitra' : 'Order Bahan ke Pusat & Belanja Booth'}</span>
                </h1>
                <p class="text-xs sm:text-sm text-gray-500 dark:text-gray-400 mt-0.5">
                    ${isAdmin
                        ? 'Tarik otomatis dari permintaan mitra atau prediksi gabungan semua booth, lalu catat belanja ke supplier (stok & keuangan otomatis update).'
                        : 'Tarik otomatis dari hasil prediksi stok booth Anda untuk kirim permintaan bahan ke Gudang Pusat, atau catat belanja mandiri.'}
                </p>
            </div>
            <div class="flex flex-wrap gap-2">
                <button onclick="FranchiseApp.switchBelanjaTab('utama')" class="px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${activeBelanjaTab === 'utama' ? 'bg-red-600 text-white shadow-md' : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-700'}">
                    ${isAdmin ? '<i class="fas fa-truck-loading mr-1"></i>Belanja ke Supplier' : '<i class="fas fa-paper-plane mr-1"></i>Kirim Order ke Pusat'}
                </button>
                <button onclick="FranchiseApp.switchBelanjaTab('kedua')" class="px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer flex items-center gap-1.5 ${activeBelanjaTab === 'kedua' ? 'bg-red-600 text-white shadow-md' : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-700'}">
                    ${isAdmin ? `<i class="fas fa-inbox"></i>Order Masuk Mitra ${pendingOrders.length ? `<span class="px-1.5 py-0.5 text-[10px] rounded-full bg-amber-400 text-amber-950 font-extrabold">${pendingOrders.length}</span>` : ''}` : '<i class="fas fa-bag-shopping"></i>Belanja Mandiri / Luar'}
                </button>
                <button onclick="FranchiseApp.switchBelanjaTab('riwayat')" class="px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${activeBelanjaTab === 'riwayat' ? 'bg-red-600 text-white shadow-md' : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-700'}">
                    <i class="fas fa-history mr-1"></i>Riwayat
                </button>
            </div>
        </div>

        ${renderColorLegend()}

        <div id="belanja-tab-body">
            ${renderBelanjaTabContent(isAdmin, pendingOrders)}
        </div>`;
    }

    function renderBelanjaTabContent(isAdmin, pendingOrders) {
        if (activeBelanjaTab === 'riwayat') {
            const list = isAdmin ? stateBelanja : stateBelanja;
            const rows = list.length === 0
                ? `<tr><td colspan="6" class="py-8 text-center text-gray-400">Belum ada riwayat belanja.</td></tr>`
                : list.map(b => `
                    <tr class="border-b border-gray-100 dark:border-gray-800">
                        <td class="px-3 py-2.5 text-xs text-gray-500">${esc(b.tanggal)}</td>
                        <td class="px-3 py-2.5 text-xs font-bold text-gray-900 dark:text-white">${esc(b.supplier_nama || (isAdmin ? 'Supplier Utama' : 'Belanja Mandiri'))}</td>
                        <td class="px-3 py-2.5 text-xs"><span class="px-2 py-0.5 rounded-lg bg-sky-100 dark:bg-sky-900/40 text-sky-700 dark:text-sky-300 font-bold uppercase text-[10px]">${esc(b.sumber)}</span></td>
                        <td class="px-3 py-2.5 text-xs text-gray-600 dark:text-gray-300">${(b.items || []).map(x => `${esc(x.nama_bahan)} (${esc(x.kemasan_label)} ×${x.qty_beli})`).join(', ')}</td>
                        <td class="px-3 py-2.5 text-right font-extrabold text-red-600 dark:text-red-400">${rp(b.total_belanja)}</td>
                        <td class="px-3 py-2.5 text-center">
                            <button onclick="FranchiseApp.deleteBelanja(${b.id})" class="text-red-500 hover:text-red-700 text-xs cursor-pointer"><i class="fas fa-trash"></i></button>
                        </td>
                    </tr>`).join('');

            const mitraOrderRows = !isAdmin ? `
                <div class="glass-table rounded-3xl overflow-hidden border border-gray-200/80 dark:border-gray-800 mb-5">
                    <div class="p-4 border-b border-gray-100 dark:border-gray-800"><h3 class="font-bold text-sm text-gray-900 dark:text-white">Riwayat Permintaan Order ke Gudang Pusat</h3></div>
                    <div class="overflow-x-auto"><table class="w-full text-xs">
                        <thead><tr class="bg-gray-50 dark:bg-gray-800/50 text-gray-500 uppercase text-[11px]">
                            <th class="px-3 py-2 text-left">No. Nota</th><th class="px-3 py-2 text-left">Tanggal</th><th class="px-3 py-2 text-left">Item</th><th class="px-3 py-2 text-right">Total</th><th class="px-3 py-2 text-center">Status</th><th class="px-3 py-2 text-center">Aksi</th>
                        </tr></thead>
                        <tbody>${stateOrders.length === 0 ? '<tr><td colspan="6" class="py-6 text-center text-gray-400">Belum ada order ke pusat.</td></tr>' : stateOrders.map(o => `
                            <tr class="border-b border-gray-100 dark:border-gray-800">
                                <td class="px-3 py-2.5 font-mono font-bold">${esc(o.no_nota)}</td>
                                <td class="px-3 py-2.5 text-gray-500">${esc(o.tanggal)}</td>
                                <td class="px-3 py-2.5">${(o.items || []).map(x => `${esc(x.nama_bahan)} (${esc(x.kemasan_label)} ×${x.qty})`).join(', ')}</td>
                                <td class="px-3 py-2.5 text-right font-bold">${rp(o.total_mitra)}</td>
                                <td class="px-3 py-2.5 text-center"><span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${o.status_order === 'selesai' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'}">${esc(o.status_order).toUpperCase()}</span></td>
                                <td class="px-3 py-2.5 text-center"><button onclick="FranchiseApp.printNota(${o.id})" class="px-2.5 py-1 rounded-lg bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-200 text-[11px] font-bold cursor-pointer"><i class="fas fa-print mr-1"></i>Nota</button></td>
                            </tr>`).join('')}
                        </tbody></table></div>
                </div>` : '';

            return `${mitraOrderRows}
            <div class="glass-table rounded-3xl overflow-hidden border border-gray-200/80 dark:border-gray-800">
                <div class="p-4 border-b border-gray-100 dark:border-gray-800"><h3 class="font-bold text-sm text-gray-900 dark:text-white">${isAdmin ? 'Riwayat Belanja Gudang ke Supplier' : 'Riwayat Belanja Mandiri Booth'}</h3></div>
                <div class="overflow-x-auto"><table class="w-full text-xs">
                    <thead><tr class="bg-gray-50 dark:bg-gray-800/50 text-gray-500 uppercase text-[11px]">
                        <th class="px-3 py-2.5 text-left">Tanggal</th><th class="px-3 py-2.5 text-left">Supplier / Toko</th><th class="px-3 py-2.5 text-left">Sumber</th><th class="px-3 py-2.5 text-left">Daftar Item</th><th class="px-3 py-2.5 text-right">Total Belanja</th><th class="px-3 py-2.5 text-center">Aksi</th>
                    </tr></thead>
                    <tbody>${rows}</tbody>
                </table></div>
            </div>`;
        }

        if (activeBelanjaTab === 'kedua' && isAdmin) {
            const rows = pendingOrders.length === 0
                ? `<tr><td colspan="6" class="py-10 text-center text-gray-400">Tidak ada permintaan order mitra yang menunggu.</td></tr>`
                : pendingOrders.map(o => `
                    <tr class="border-b border-gray-100 dark:border-gray-800">
                        <td class="px-3 py-3 font-mono font-bold text-xs">${esc(o.no_nota)}</td>
                        <td class="px-3 py-3 text-xs text-gray-500">${esc(o.tanggal)}</td>
                        <td class="px-3 py-3 font-bold text-xs">${esc(o.nama_mitra)}</td>
                        <td class="px-3 py-3 text-xs">${(o.items || []).map(x => `${esc(x.nama_bahan)} (${esc(x.kemasan_label)} ×${x.qty})`).join(', ')}</td>
                        <td class="px-3 py-3 text-right font-extrabold">${rp(o.total_mitra)}</td>
                        <td class="px-3 py-3 text-center whitespace-nowrap">
                            <button onclick="FranchiseApp.printNota(${o.id})" class="px-2.5 py-1 rounded-lg bg-red-600 text-white text-[11px] font-bold mr-1 cursor-pointer"><i class="fas fa-print mr-1"></i>Cetak Nota</button>
                            <button onclick="FranchiseApp.markOrderLunas(${o.id})" class="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold cursor-pointer">Proses & Lunasi</button>
                        </td>
                    </tr>`).join('');
            return `
            <div class="glass-table rounded-3xl overflow-hidden border border-gray-200/80 dark:border-gray-800">
                <div class="p-4 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between">
                    <div>
                        <h3 class="font-bold text-sm text-gray-900 dark:text-white">Permintaan Order Masuk dari Mitra</h3>
                        <p class="text-[11px] text-gray-500">Order yang dikirim oleh mitra dari halaman Belanja Booth mereka.</p>
                    </div>
                </div>
                <div class="overflow-x-auto"><table class="w-full text-xs">
                    <thead><tr class="bg-gray-50 dark:bg-gray-800/50 text-gray-500 uppercase text-[11px]">
                        <th class="px-3 py-2.5 text-left">No. Nota</th><th class="px-3 py-2.5 text-left">Tanggal</th><th class="px-3 py-2.5 text-left">Mitra</th><th class="px-3 py-2.5 text-left">Item Diminta</th><th class="px-3 py-2.5 text-right">Total Tagihan</th><th class="px-3 py-2.5 text-center">Aksi</th>
                    </tr></thead>
                    <tbody>${rows}</tbody>
                </table></div>
            </div>`;
        }

        // Main shopping/order builder (Admin Belanja ke Supplier OR Mitra Order ke Pusat / Belanja Luar)
        const isMitraOrderKePusat = !isAdmin && activeBelanjaTab === 'utama';
        const totalDraft = belanjaDraftItems.reduce((s, it) => s + ((Number(it.qty_beli) || 0) * (Number(it.harga_aktual) || 0)), 0);

        const draftRows = belanjaDraftItems.length === 0
            ? `<tr><td colspan="7" class="py-8 text-center text-gray-400 text-xs">Daftar masih kosong. Klik tombol <b>Tarik dari Prediksi</b> atau tambah manual di bawah.</td></tr>`
            : belanjaDraftItems.map((it, idx) => `
                <tr class="border-b border-gray-100 dark:border-gray-800">
                    <td class="px-3 py-2 font-bold text-gray-900 dark:text-white">${esc(it.nama_bahan)}</td>
                    <td class="px-3 py-2 text-xs"><span class="px-2 py-0.5 rounded-lg bg-sky-100 dark:bg-sky-900/40 text-sky-800 dark:text-sky-200 font-semibold">${esc(it.kemasan_label)}</span></td>
                    <td class="px-3 py-2 text-center"><span class="px-2 py-1 rounded-lg text-xs ${CLS_AUTO}">${it.qty_saran || '-'}</span></td>
                    <td class="px-3 py-2 text-center">
                        <input type="number" min="1" value="${it.qty_beli}" onchange="FranchiseApp.updateBelanjaDraft(${idx}, 'qty_beli', this.value)" class="w-16 text-center rounded-lg px-2 py-1 text-xs font-bold ${CLS_WAJIB}">
                    </td>
                    <td class="px-3 py-2 text-right">
                        <input type="number" min="0" value="${it.harga_aktual}" ${isMitraOrderKePusat ? 'readonly' : ''} onchange="FranchiseApp.updateBelanjaDraft(${idx}, 'harga_aktual', this.value)" class="w-28 text-right rounded-lg px-2 py-1 text-xs font-bold ${isMitraOrderKePusat ? CLS_AUTO : CLS_EDITABLE}">
                    </td>
                    <td class="px-3 py-2 text-right font-extrabold text-emerald-700 dark:text-emerald-300">${rp((Number(it.qty_beli) || 0) * (Number(it.harga_aktual) || 0))}</td>
                    <td class="px-3 py-2 text-center">
                        <button type="button" onclick="FranchiseApp.removeBelanjaDraft(${idx})" class="text-red-500 hover:text-red-700 cursor-pointer"><i class="fas fa-times"></i></button>
                    </td>
                </tr>`).join('');

        return `
        <div class="glass-stat rounded-3xl p-4 sm:p-5 border border-gray-200/80 dark:border-gray-800">
            <div class="flex flex-wrap items-center justify-between gap-2 mb-4">
                <h3 class="font-bold text-sm sm:text-base text-gray-900 dark:text-white">
                    ${isAdmin ? 'Form Belanja Gudang ke Supplier' : (isMitraOrderKePusat ? 'Form Kirim Permintaan Bahan ke Gudang Pusat' : 'Form Catat Belanja Mandiri / Luar (Es Batu, Galon, dll)')}
                </h3>
                <div class="flex flex-wrap gap-2">
                    ${isAdmin ? `
                    <button type="button" onclick="FranchiseApp.tarikDariOrderMitra()" class="px-3 py-1.5 rounded-xl bg-sky-100 dark:bg-sky-900/40 border border-sky-400 text-sky-900 dark:text-sky-200 text-xs font-bold cursor-pointer">
                        <i class="fas fa-inbox mr-1"></i>Tarik dari Order Mitra (${pendingOrders.length})
                    </button>` : ''}
                    ${(isAdmin || isMitraOrderKePusat) ? `
                    <button type="button" onclick="FranchiseApp.tarikDariPrediksi()" class="px-3 py-1.5 rounded-xl bg-sky-100 dark:bg-sky-900/40 border border-sky-400 text-sky-900 dark:text-sky-200 text-xs font-bold cursor-pointer">
                        <i class="fas fa-wand-magic-sparkles mr-1"></i>Tarik Otomatis dari Prediksi Stok
                    </button>` : ''}
                </div>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
                <div>
                    <label class="block text-[11px] font-bold text-gray-600 dark:text-gray-300 mb-1">Tanggal *</label>
                    <input type="date" id="belanja-tanggal" value="${todayISO()}" class="w-full rounded-xl px-3 py-2 text-xs font-semibold ${CLS_WAJIB}">
                </div>
                <div>
                    <label class="block text-[11px] font-bold text-gray-600 dark:text-gray-300 mb-1">${isAdmin ? 'Nama Supplier (Opsional)' : (isMitraOrderKePusat ? 'Tujuan Order' : 'Nama Toko / Tempat Beli')}</label>
                    <input type="text" id="belanja-supplier" value="${isMitraOrderKePusat ? 'Gudang Pusat HALTEA' : ''}" ${isMitraOrderKePusat ? 'readonly' : ''} placeholder="${isAdmin ? 'Contoh: Supplier Powder Jaya' : 'Contoh: Agen Es Batu'}" class="w-full rounded-xl px-3 py-2 text-xs font-semibold ${isMitraOrderKePusat ? CLS_AUTO : CLS_WAJIB}">
                </div>
                <div>
                    <label class="block text-[11px] font-bold text-gray-600 dark:text-gray-300 mb-1">Catatan (Opsional)</label>
                    <input type="text" id="belanja-catatan" placeholder="Keterangan tambahan..." class="w-full rounded-xl px-3 py-2 text-xs ${CLS_EDITABLE}">
                </div>
            </div>

            <!-- Bar Tambah Item -->
            <div class="p-3 rounded-2xl bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 mb-4">
                <div class="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                    <div class="sm:col-span-4">
                        <label class="block text-[11px] font-bold text-gray-600 dark:text-gray-300 mb-1">Pilih / Ketik Bahan</label>
                        ${isMitraOrderKePusat || (isAdmin && stateHarga.length > 0) ? `
                        <select id="belanja-add-bahan" class="w-full rounded-xl px-3 py-2 text-xs font-semibold ${CLS_WAJIB}">
                            ${stateHarga.map(b => `<option value="${b.id}">${esc(b.nama_bahan)}</option>`).join('')}
                        </select>` : `
                        <input type="text" id="belanja-add-nama-bebas" placeholder="Contoh: Es Batu Kristal" class="w-full rounded-xl px-3 py-2 text-xs font-semibold ${CLS_WAJIB}">`}
                    </div>
                    <div class="sm:col-span-4">
                        <label class="block text-[11px] font-bold text-gray-600 dark:text-gray-300 mb-1">Kemasan</label>
                        <div class="flex gap-1.5">
                            <select id="belanja-add-kemasan" onchange="FranchiseApp.toggleCustomGram('belanja')" class="w-full rounded-xl px-2.5 py-2 text-xs font-bold ${CLS_EDITABLE}">
                                <option value="1000">1 kg (1000 gr)</option>
                                <option value="500">½ kg (500 gr)</option>
                                <option value="250">¼ kg (250 gr)</option>
                                <option value="custom">Custom (Gram)...</option>
                            </select>
                            <input type="number" id="belanja-add-custom-gram" value="300" min="1" class="hidden w-24 rounded-xl px-2 py-2 text-xs font-bold ${CLS_WAJIB}">
                        </div>
                    </div>
                    <div class="sm:col-span-2">
                        <label class="block text-[11px] font-bold text-gray-600 dark:text-gray-300 mb-1">Qty</label>
                        <input type="number" id="belanja-add-qty" value="1" min="1" class="w-full rounded-xl px-3 py-2 text-xs font-bold text-center ${CLS_WAJIB}">
                    </div>
                    <div class="sm:col-span-2">
                        <button type="button" onclick="FranchiseApp.addBelanjaDraftItem(${isAdmin}, ${isMitraOrderKePusat})" class="w-full bg-red-600 hover:bg-red-700 text-white font-bold py-2 px-3 rounded-xl text-xs cursor-pointer">
                            <i class="fas fa-plus mr-1"></i>Tambah
                        </button>
                    </div>
                </div>
            </div>

            <div class="overflow-x-auto mb-4">
                <table class="w-full text-xs">
                    <thead>
                        <tr class="bg-gray-50 dark:bg-gray-800/50 text-gray-500 uppercase text-[11px]">
                            <th class="px-3 py-2 text-left">Bahan Baku</th>
                            <th class="px-3 py-2 text-left">Kemasan</th>
                            <th class="px-3 py-2 text-center">Saran Prediksi</th>
                            <th class="px-3 py-2 text-center">Qty Beli</th>
                            <th class="px-3 py-2 text-right">${isMitraOrderKePusat ? 'Harga Mitra (Otomatis)' : 'Harga Aktual (Bisa Edit)'}</th>
                            <th class="px-3 py-2 text-right">Subtotal (Otomatis)</th>
                            <th class="px-3 py-2 text-center w-10"></th>
                        </tr>
                    </thead>
                    <tbody>${draftRows}</tbody>
                </table>
            </div>

            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-gray-200 dark:border-gray-800">
                <div class="flex items-center gap-2">
                    <span class="text-xs font-bold text-gray-500 uppercase">Total ${isMitraOrderKePusat ? 'Estimasi Order' : 'Belanja'}:</span>
                    <span class="text-xl font-extrabold text-red-600 dark:text-red-400">${rp(totalDraft)}</span>
                </div>
                <button type="button" onclick="FranchiseApp.submitBelanja(${isAdmin}, ${isMitraOrderKePusat})" class="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-5 py-2.5 rounded-xl text-xs flex items-center justify-center gap-2 shadow-md cursor-pointer">
                    <i class="fas ${isMitraOrderKePusat ? 'fa-paper-plane' : 'fa-check-circle'}"></i>
                    ${isMitraOrderKePusat ? 'Kirim Permintaan ke Gudang Pusat' : 'Simpan Belanja (Stok & Keuangan Otomatis)'}
                </button>
            </div>
        </div>`;
    }

    function addBelanjaDraftItem(isAdmin, isMitraOrderKePusat) {
        const kemVal = document.getElementById('belanja-add-kemasan')?.value || '1000';
        const customGram = Number(document.getElementById('belanja-add-custom-gram')?.value) || 300;
        const beratGram = kemVal === 'custom' ? Math.max(1, customGram) : Number(kemVal);
        const qty = Math.max(1, Number(document.getElementById('belanja-add-qty')?.value) || 1);

        const sel = document.getElementById('belanja-add-bahan');
        if (sel) {
            const bahan = stateHarga.find(b => String(b.id) === String(sel.value));
            if (!bahan) return showToast('Pilih bahan baku dulu.', 'warn');
            const harga = isMitraOrderKePusat ? calcHargaKemasan(bahan, beratGram) : calcBeliKemasan(bahan, beratGram);
            belanjaDraftItems.push({
                bahan_id: bahan.id,
                nama_bahan: bahan.nama_bahan,
                berat_gram: beratGram,
                kemasan_label: formatKemasanLabel(beratGram),
                qty_saran: 0,
                qty_beli: qty,
                harga_estimasi: harga,
                harga_aktual: harga
            });
        } else {
            const nama = (document.getElementById('belanja-add-nama-bebas')?.value || '').trim();
            if (!nama) return showToast('Ketik nama barang yang dibeli.', 'warn');
            belanjaDraftItems.push({
                bahan_id: null,
                nama_bahan: nama,
                berat_gram: beratGram,
                kemasan_label: formatKemasanLabel(beratGram),
                qty_saran: 0,
                qty_beli: qty,
                harga_estimasi: 0,
                harga_aktual: 0
            });
        }
        renderBelanjaPage();
    }

    function tarikDariOrderMitra() {
        const pending = stateOrders.filter(o => o.status_order === 'menunggu');
        if (pending.length === 0) return showToast('Belum ada order mitra yang menunggu.', 'warn');
        const map = {};
        pending.forEach(o => {
            (o.items || []).forEach(it => {
                const key = `${it.nama_bahan}__${it.berat_gram}`;
                if (!map[key]) {
                    const ref = stateHarga.find(b => String(b.id) === String(it.bahan_id) || b.nama_bahan.toLowerCase() === String(it.nama_bahan).toLowerCase());
                    const hargaBeli = ref ? calcBeliKemasan(ref, it.berat_gram) : 0;
                    map[key] = {
                        bahan_id: ref?.id || it.bahan_id,
                        nama_bahan: it.nama_bahan,
                        berat_gram: it.berat_gram || 1000,
                        kemasan_label: it.kemasan_label || formatKemasanLabel(it.berat_gram),
                        qty_saran: 0,
                        qty_beli: 0,
                        harga_estimasi: hargaBeli,
                        harga_aktual: hargaBeli
                    };
                }
                map[key].qty_saran += Number(it.qty) || 1;
                map[key].qty_beli += Number(it.qty) || 1;
            });
        });
        belanjaDraftItems = Object.values(map);
        showToast(`Berhasil menarik ${belanjaDraftItems.length} item dari ${pending.length} order mitra!`, 'success');
        renderBelanjaPage();
    }

    async function tarikDariPrediksi() {
        const isAdmin = getRole() === 'admin';
        const isMitraOrderKePusat = !isAdmin && activeBelanjaTab === 'utama';
        try {
            const res = await apiFetch('/api/prediksi/rekomendasi');
            const rekom = res && res.ok ? await res.json() : [];
            const list = Array.isArray(rekom) ? rekom : (rekom.data || rekom.rekomendasi || []);
            const needed = list.filter(r => (Number(r.rekomendasi_beli || r.jumlah_beli || r.kebutuhan || 0)) > 0);

            if (needed.length === 0) {
                // Fallback: populate from master harga so user still gets a quick template
                if (stateHarga.length === 0) return showToast('Belum ada data prediksi. Jalankan prediksi stok terlebih dahulu.', 'warn');
                belanjaDraftItems = stateHarga.slice(0, 5).map(b => {
                    const harga = isMitraOrderKePusat ? calcHargaKemasan(b, 1000) : calcBeliKemasan(b, 1000);
                    return {
                        bahan_id: b.id,
                        nama_bahan: b.nama_bahan,
                        berat_gram: 1000,
                        kemasan_label: '1 kg (1000 gr)',
                        qty_saran: 1,
                        qty_beli: 1,
                        harga_estimasi: harga,
                        harga_aktual: harga
                    };
                });
                showToast('Saran belanja disiapkan dari daftar bahan utama (silakan sesuaikan qty).', 'info');
            } else {
                belanjaDraftItems = needed.map(r => {
                    const nama = r.nama_barang || r.nama_bahan || 'Bahan Baku';
                    const gramNeed = Number(r.rekomendasi_beli || r.jumlah_beli || r.kebutuhan || 1000);
                    const qtyKg = Math.max(1, Math.ceil(gramNeed / 1000));
                    const ref = stateHarga.find(b => b.nama_bahan.toLowerCase().includes(nama.toLowerCase()) || nama.toLowerCase().includes(b.nama_bahan.toLowerCase()));
                    const harga = ref ? (isMitraOrderKePusat ? calcHargaKemasan(ref, 1000) : calcBeliKemasan(ref, 1000)) : 0;
                    return {
                        barang_id: r.id_barang || r.id || null,
                        bahan_id: ref?.id || null,
                        nama_bahan: nama,
                        berat_gram: 1000,
                        kemasan_label: '1 kg (1000 gr)',
                        qty_saran: qtyKg,
                        qty_beli: qtyKg,
                        harga_estimasi: harga,
                        harga_aktual: harga
                    };
                });
                showToast(`Berhasil menarik ${belanjaDraftItems.length} bahan dari hasil Prediksi Stok!`, 'success');
            }
            renderBelanjaPage();
        } catch (e) {
            showToast('Gagal mengambil data prediksi: ' + e.message, 'error');
        }
    }

    async function submitBelanja(isAdmin, isMitraOrderKePusat) {
        if (belanjaDraftItems.length === 0) return showToast('Daftar belanja masih kosong.', 'warn');
        const tanggal = document.getElementById('belanja-tanggal')?.value || todayISO();
        const supplier = document.getElementById('belanja-supplier')?.value || '';
        const catatan = document.getElementById('belanja-catatan')?.value || '';

        if (isMitraOrderKePusat) {
            // Send as Franchise Order to Admin Pusat
            const user = getUser();
            const res = await apiFetch('/api/franchise/orders', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    tanggal,
                    mitra_id: user.id,
                    nama_mitra: user.nama_booth || user.nama || 'Mitra',
                    catatan,
                    items: belanjaDraftItems.map(it => ({
                        bahan_id: it.bahan_id,
                        nama_bahan: it.nama_bahan,
                        kemasan_label: it.kemasan_label,
                        berat_gram: it.berat_gram,
                        qty: it.qty_beli,
                        harga_satuan_mitra: it.harga_aktual
                    }))
                })
            });
            if (res && res.ok) {
                belanjaDraftItems = [];
                showToast('Permintaan order berhasil dikirim ke Gudang Pusat!', 'success');
                await fetchOrders();
                activeBelanjaTab = 'riwayat';
                renderBelanjaPage();
            }
            return;
        }

        // Save actual purchase -> auto-updates stock & financial expense
        const res = await apiFetch('/api/belanja', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                tanggal,
                sumber: belanjaDraftItems.some(i => i.qty_saran > 0) ? 'prediksi' : 'manual',
                supplier_nama: supplier,
                catatan,
                items: belanjaDraftItems
            })
        });
        if (res && res.ok) {
            belanjaDraftItems = [];
            showToast('Belanja disimpan! Stok otomatis bertambah & tercatat di Laporan Keuangan.', 'success');
            await fetchBelanja();
            activeBelanjaTab = 'riwayat';
            renderBelanjaPage();
        }
    }

    async function deleteBelanja(id) {
        if (!confirm('Hapus riwayat belanja ini?')) return;
        const res = await apiFetch(`/api/belanja/${id}`, { method: 'DELETE' });
        if (res && res.ok) {
            showToast('Riwayat belanja dihapus.', 'success');
            await fetchBelanja();
            renderBelanjaPage();
        }
    }

    // ============================================================
    // 3. LAPORAN KEUANGAN TERPADU (1 MENU, MULTI-TAB, TERPISAH)
    // ============================================================
    let cachedTrx = [];
    async function loadKeuanganPage() {
        const container = document.getElementById('page-laporan-keuangan');
        if (!container) return;

        const [trxRes] = await Promise.all([
            apiFetch('/api/transaksi'),
            fetchOrders(),
            fetchBelanja(),
            fetchKeuManual()
        ]);
        cachedTrx = trxRes && trxRes.ok ? await trxRes.json() : [];
        if (!Array.isArray(cachedTrx)) cachedTrx = cachedTrx.data || [];

        // If Mitra, ensure active tab is valid (no franchise/monitoring tabs)
        if (getRole() !== 'admin' && (activeKeuTab === 'franchise' || activeKeuTab === 'pantau_booth')) {
            activeKeuTab = 'ringkasan';
        }
        renderKeuanganPage();
    }

    function filterByPeriod(dateStr) {
        if (!dateStr || activeKeuPeriod === 'all') return true;
        const d = String(dateStr).slice(0, 10);
        const now = new Date();
        if (activeKeuPeriod === 'this_month') {
            return d.slice(0, 7) === now.toISOString().slice(0, 7);
        }
        if (activeKeuPeriod === 'last_7_days') {
            const past = new Date(now);
            past.setDate(past.getDate() - 7);
            return d >= past.toISOString().slice(0, 10);
        }
        return true;
    }

    function buildCashflowRows(isAdmin) {
        const rows = [];
        if (isAdmin) {
            // Uang Masuk Gudang = Nota Mitra yang LUNAS
            stateOrders.filter(o => o.status_bayar === 'lunas' && filterByPeriod(o.tanggal)).forEach(o => {
                rows.push({
                    tanggal: o.tanggal,
                    keterangan: `Pembayaran Nota Mitra ${o.no_nota} (${o.nama_mitra})`,
                    sumber: 'Otomatis - Nota Mitra',
                    masuk: Number(o.total_mitra) || 0,
                    keluar: 0,
                    manualId: null
                });
            });
            // Uang Keluar Gudang = Belanja ke Supplier
            stateBelanja.filter(b => filterByPeriod(b.tanggal)).forEach(b => {
                rows.push({
                    tanggal: b.tanggal,
                    keterangan: `Belanja Supplier ${b.supplier_nama || ''} (${(b.items || []).length} item)`,
                    sumber: 'Otomatis - Belanja Gudang',
                    masuk: 0,
                    keluar: Number(b.total_belanja) || 0,
                    manualId: null
                });
            });
        } else {
            // Uang Masuk Booth = Penjualan Kasir
            const byDate = {};
            cachedTrx.filter(t => filterByPeriod(t.tanggal)).forEach(t => {
                const dt = String(t.tanggal || '').slice(0, 10);
                byDate[dt] = (byDate[dt] || 0) + (Number(t.total_bayar) || 0);
            });
            Object.entries(byDate).forEach(([dt, total]) => {
                rows.push({
                    tanggal: dt,
                    keterangan: 'Total Penjualan Kasir Harian Booth',
                    sumber: 'Otomatis - Kasir POS',
                    masuk: total,
                    keluar: 0,
                    manualId: null
                });
            });
            // Uang Keluar Booth = Order ke Pusat + Belanja Mandiri
            stateOrders.filter(o => filterByPeriod(o.tanggal)).forEach(o => {
                rows.push({
                    tanggal: o.tanggal,
                    keterangan: `Order Bahan ke Gudang Pusat (${o.no_nota})`,
                    sumber: 'Otomatis - Order Pusat',
                    masuk: 0,
                    keluar: Number(o.total_mitra) || 0,
                    manualId: null
                });
            });
            stateBelanja.filter(b => filterByPeriod(b.tanggal)).forEach(b => {
                rows.push({
                    tanggal: b.tanggal,
                    keterangan: `Belanja Mandiri ${b.supplier_nama || ''}`,
                    sumber: 'Otomatis - Belanja Booth',
                    masuk: 0,
                    keluar: Number(b.total_belanja) || 0,
                    manualId: null
                });
            });
        }

        // Manual Operational entries (Gudang or Booth)
        stateKeuManual.filter(k => filterByPeriod(k.tanggal)).forEach(k => {
            rows.push({
                tanggal: k.tanggal,
                keterangan: `[${k.kategori}] ${k.keterangan}`,
                sumber: 'Manual - Operasional',
                masuk: k.tipe === 'masuk' ? Number(k.nominal) || 0 : 0,
                keluar: k.tipe === 'keluar' ? Number(k.nominal) || 0 : 0,
                manualId: k.id
            });
        });

        rows.sort((a, b) => String(b.tanggal).localeCompare(String(a.tanggal)));
        return rows;
    }

    function renderKeuanganPage() {
        const container = document.getElementById('page-laporan-keuangan');
        if (!container) return;
        const isAdmin = getRole() === 'admin';
        const cfRows = buildCashflowRows(isAdmin);
        const totalMasuk = cfRows.reduce((s, r) => s + r.masuk, 0);
        const totalKeluar = cfRows.reduce((s, r) => s + r.keluar, 0);
        const labaBersih = totalMasuk - totalKeluar;

        container.innerHTML = `
        <div class="mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-200/70 dark:border-gray-800 pb-4">
            <div>
                <h1 class="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
                    <i class="fas fa-file-invoice-dollar text-red-600"></i>
                    <span>${isAdmin ? 'Laporan Keuangan Gudang & Franchise' : 'Laporan Keuangan Booth'}</span>
                </h1>
                <p class="text-xs sm:text-sm text-gray-500 dark:text-gray-400 mt-0.5">
                    ${isAdmin
                        ? 'Keuangan Gudang Pusat terpisah rapi dari kas booth. Semua nota mitra & belanja supplier otomatis masuk.'
                        : 'Pantau uang masuk dari kasir, belanja bahan, dan biaya operasional booth Anda secara otomatis.'}
                </p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
                <select onchange="FranchiseApp.setKeuPeriod(this.value)" class="text-xs font-bold px-3 py-2 rounded-xl ${CLS_EDITABLE}">
                    <option value="this_month" ${activeKeuPeriod === 'this_month' ? 'selected' : ''}>Bulan Ini</option>
                    <option value="last_7_days" ${activeKeuPeriod === 'last_7_days' ? 'selected' : ''}>7 Hari Terakhir</option>
                    <option value="all" ${activeKeuPeriod === 'all' ? 'selected' : ''}>Semua Waktu</option>
                </select>
                <button onclick="FranchiseApp.exportKeuanganCSV()" class="bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer">
                    <i class="fas fa-file-excel"></i> Export Excel
                </button>
            </div>
        </div>

        ${renderColorLegend()}

        <!-- Tabs -->
        <div class="flex flex-wrap gap-2 mb-5">
            <button onclick="FranchiseApp.switchKeuTab('ringkasan')" class="px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${activeKeuTab === 'ringkasan' ? 'bg-red-600 text-white shadow-md' : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-700'}">
                <i class="fas fa-chart-pie mr-1.5"></i>Ringkasan Untung / Rugi
            </button>
            <button onclick="FranchiseApp.switchKeuTab('aruskas')" class="px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${activeKeuTab === 'aruskas' ? 'bg-red-600 text-white shadow-md' : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-700'}">
                <i class="fas fa-money-bill-transfer mr-1.5"></i>Arus Kas (${isAdmin ? 'Gudang' : 'Booth'})
            </button>
            ${isAdmin ? `
            <button onclick="FranchiseApp.switchKeuTab('franchise')" class="px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${activeKeuTab === 'franchise' ? 'bg-red-600 text-white shadow-md' : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-700'}">
                <i class="fas fa-store mr-1.5"></i>Profit Franchise & Tagihan Mitra
            </button>
            <button onclick="FranchiseApp.switchKeuTab('pantau_booth')" class="px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${activeKeuTab === 'pantau_booth' ? 'bg-red-600 text-white shadow-md' : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-700'}">
                <i class="fas fa-eye mr-1.5"></i>Pantauan Omzet Booth
            </button>` : ''}
        </div>

        <!-- 3 Kartu Besar Utama (Hijau Otomatis) -->
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-5">
            <div class="rounded-2xl p-5 bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-800">
                <span class="text-[11px] font-bold uppercase text-emerald-700 dark:text-emerald-300">Total Uang Masuk (Otomatis)</span>
                <h3 class="text-2xl sm:text-3xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-1">${rp(totalMasuk)}</h3>
                <p class="text-[11px] text-emerald-700/70 dark:text-emerald-300/70 mt-1">${isAdmin ? 'Dari pembayaran nota mitra lunas' : 'Dari penjualan kasir booth'}</p>
            </div>
            <div class="rounded-2xl p-5 bg-red-50/80 dark:bg-red-950/30 border border-red-200 dark:border-red-800">
                <span class="text-[11px] font-bold uppercase text-red-700 dark:text-red-300">Total Uang Keluar (Otomatis + Biaya)</span>
                <h3 class="text-2xl sm:text-3xl font-extrabold text-red-600 dark:text-red-400 mt-1">${rp(totalKeluar)}</h3>
                <p class="text-[11px] text-red-700/70 dark:text-red-300/70 mt-1">${isAdmin ? 'Belanja supplier + biaya gudang' : 'Order pusat + belanja + biaya booth'}</p>
            </div>
            <div class="rounded-2xl p-5 bg-blue-50/80 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800">
                <span class="text-[11px] font-bold uppercase text-blue-700 dark:text-blue-300">Untung Bersih / Laba (Otomatis)</span>
                <h3 class="text-2xl sm:text-3xl font-extrabold ${labaBersih >= 0 ? 'text-blue-600 dark:text-blue-400' : 'text-red-600'} mt-1">${rp(labaBersih)}</h3>
                <p class="text-[11px] text-blue-700/70 dark:text-blue-300/70 mt-1">Uang Masuk − Uang Keluar</p>
            </div>
        </div>

        <div id="keuangan-tab-content">
            ${renderKeuTabBody(isAdmin, cfRows)}
        </div>`;
    }

    function renderKeuTabBody(isAdmin, cfRows) {
        if (activeKeuTab === 'ringkasan') {
            return `
            <div class="glass-stat rounded-3xl p-5 border border-amber-300 dark:border-amber-800/60">
                <h3 class="font-bold text-sm text-gray-900 dark:text-white mb-1 flex items-center gap-2">
                    <i class="fas fa-plus-circle text-amber-500"></i>
                    Catat Biaya Operasional / Pemasukan Lain (${isAdmin ? 'Gudang Pusat' : 'Booth'})
                </h3>
                <p class="text-[11px] text-gray-500 mb-3">Penjualan & Belanja Bahan sudah masuk otomatis. Gunakan form kuning ini hanya untuk biaya lain seperti ${isAdmin ? 'plastik packing, ongkir, gaji admin gudang' : 'sewa tempat, listrik, es batu, gaji kasir'}.</p>
                <form onsubmit="FranchiseApp.submitKeuManual(event)" class="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                    <div class="sm:col-span-2">
                        <label class="block text-[11px] font-bold text-gray-600 dark:text-gray-300 mb-1">Tanggal *</label>
                        <input type="date" id="km-tanggal" value="${todayISO()}" required class="w-full rounded-xl px-2.5 py-2 text-xs font-semibold ${CLS_WAJIB}">
                    </div>
                    <div class="sm:col-span-2">
                        <label class="block text-[11px] font-bold text-gray-600 dark:text-gray-300 mb-1">Jenis *</label>
                        <select id="km-tipe" class="w-full rounded-xl px-2.5 py-2 text-xs font-bold ${CLS_WAJIB}">
                            <option value="keluar">Uang Keluar (Biaya)</option>
                            <option value="masuk">Uang Masuk (Lainnya)</option>
                        </select>
                    </div>
                    <div class="sm:col-span-2">
                        <label class="block text-[11px] font-bold text-gray-600 dark:text-gray-300 mb-1">Kategori *</label>
                        <select id="km-kategori" class="w-full rounded-xl px-2.5 py-2 text-xs font-semibold ${CLS_WAJIB}">
                            ${isAdmin
                                ? '<option>Plastik & Packing</option><option>Ongkir & Ekspedisi</option><option>Gaji Admin Gudang</option><option>Listrik & Sewa Gudang</option><option>Lainnya</option>'
                                : '<option>Sewa Booth</option><option>Listrik & Air</option><option>Es Batu & Galon</option><option>Gaji Kasir</option><option>Lainnya</option>'}
                        </select>
                    </div>
                    <div class="sm:col-span-3">
                        <label class="block text-[11px] font-bold text-gray-600 dark:text-gray-300 mb-1">Keterangan *</label>
                        <input type="text" id="km-ket" required placeholder="Contoh: Bayar listrik bulan ini" class="w-full rounded-xl px-3 py-2 text-xs ${CLS_WAJIB}">
                    </div>
                    <div class="sm:col-span-2">
                        <label class="block text-[11px] font-bold text-gray-600 dark:text-gray-300 mb-1">Nominal (Rp) *</label>
                        <input type="number" id="km-nominal" required min="1" placeholder="150000" class="w-full rounded-xl px-3 py-2 text-xs font-bold ${CLS_WAJIB}">
                    </div>
                    <div class="sm:col-span-1">
                        <button type="submit" class="w-full bg-red-600 hover:bg-red-700 text-white font-bold py-2 px-3 rounded-xl text-xs cursor-pointer">Simpan</button>
                    </div>
                </form>
            </div>`;
        }

        if (activeKeuTab === 'aruskas') {
            let saldo = 0;
            const asc = [...cfRows].reverse().map(r => {
                saldo += (r.masuk - r.keluar);
                return { ...r, saldo };
            }).reverse();

            return `
            <div class="glass-table rounded-3xl overflow-hidden border border-gray-200/80 dark:border-gray-800">
                <div class="p-4 border-b border-gray-100 dark:border-gray-800"><h3 class="font-bold text-sm text-gray-900 dark:text-white">Mutasi Arus Kas (${isAdmin ? 'Gudang Pusat' : 'Booth'})</h3></div>
                <div class="overflow-x-auto"><table class="w-full text-xs">
                    <thead><tr class="bg-gray-50 dark:bg-gray-800/50 text-gray-500 uppercase text-[11px]">
                        <th class="px-3 py-2.5 text-left">Tanggal</th>
                        <th class="px-3 py-2.5 text-left">Keterangan</th>
                        <th class="px-3 py-2.5 text-left">Sumber</th>
                        <th class="px-3 py-2.5 text-right">Masuk (+)</th>
                        <th class="px-3 py-2.5 text-right">Keluar (-)</th>
                        <th class="px-3 py-2.5 text-right">Saldo</th>
                        <th class="px-3 py-2.5 text-center w-12">Aksi</th>
                    </tr></thead>
                    <tbody>${asc.length === 0 ? '<tr><td colspan="7" class="py-8 text-center text-gray-400">Belum ada transaksi di periode ini.</td></tr>' : asc.map(r => `
                        <tr class="border-b border-gray-100 dark:border-gray-800">
                            <td class="px-3 py-2.5 text-gray-500 font-mono">${esc(r.tanggal)}</td>
                            <td class="px-3 py-2.5 font-semibold text-gray-900 dark:text-white">${esc(r.keterangan)}</td>
                            <td class="px-3 py-2.5"><span class="px-2 py-0.5 rounded-lg text-[10px] font-bold ${r.manualId ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300' : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'}">${esc(r.sumber)}</span></td>
                            <td class="px-3 py-2.5 text-right font-bold text-emerald-600 dark:text-emerald-400">${r.masuk ? rp(r.masuk) : '-'}</td>
                            <td class="px-3 py-2.5 text-right font-bold text-red-600 dark:text-red-400">${r.keluar ? rp(r.keluar) : '-'}</td>
                            <td class="px-3 py-2.5 text-right font-extrabold text-gray-900 dark:text-white">${rp(r.saldo)}</td>
                            <td class="px-3 py-2.5 text-center">${r.manualId ? `<button onclick="FranchiseApp.deleteKeuManual(${r.manualId})" class="text-red-500 hover:text-red-700 cursor-pointer"><i class="fas fa-trash"></i></button>` : '<span class="text-gray-300">-</span>'}</td>
                        </tr>`).join('')}
                    </tbody>
                </table></div>
            </div>`;
        }

        if (activeKeuTab === 'franchise' && isAdmin) {
            const periodOrders = stateOrders.filter(o => filterByPeriod(o.tanggal));
            const totalOmzetMitra = periodOrders.reduce((s, o) => s + (Number(o.total_mitra) || 0), 0);
            const totalModalSup = periodOrders.reduce((s, o) => s + (Number(o.total_modal_supplier) || 0), 0);
            const totalProfit = periodOrders.reduce((s, o) => s + (Number(o.total_profit_stokis) || 0), 0);
            const totalPiutang = periodOrders.filter(o => o.status_bayar !== 'lunas').reduce((s, o) => s + (Number(o.total_mitra) || 0), 0);

            return `
            <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
                <div class="glass-stat rounded-2xl p-4" style="--accent:#10b981"><p class="text-[10px] font-bold text-gray-400 uppercase">Total Penjualan ke Mitra</p><h4 class="text-lg font-extrabold text-gray-900 dark:text-white mt-1">${rp(totalOmzetMitra)}</h4></div>
                <div class="glass-stat rounded-2xl p-4" style="--accent:#ef4444"><p class="text-[10px] font-bold text-gray-400 uppercase">Modal Beli Supplier</p><h4 class="text-lg font-extrabold text-red-600 mt-1">${rp(totalModalSup)}</h4></div>
                <div class="glass-stat rounded-2xl p-4" style="--accent:#3b82f6"><p class="text-[10px] font-bold text-gray-400 uppercase">Total Profit Margin Stokis</p><h4 class="text-lg font-extrabold text-emerald-600 mt-1">${rp(totalProfit)}</h4></div>
                <div class="glass-stat rounded-2xl p-4" style="--accent:#f59e0b"><p class="text-[10px] font-bold text-gray-400 uppercase">Tagihan Belum Lunas</p><h4 class="text-lg font-extrabold text-amber-600 mt-1">${rp(totalPiutang)}</h4></div>
            </div>
            <div class="glass-table rounded-3xl overflow-hidden border border-gray-200/80 dark:border-gray-800">
                <div class="p-4 border-b border-gray-100 dark:border-gray-800"><h3 class="font-bold text-sm text-gray-900 dark:text-white">Daftar Tagihan & Profit per Nota Mitra</h3></div>
                <div class="overflow-x-auto"><table class="w-full text-xs">
                    <thead><tr class="bg-gray-50 dark:bg-gray-800/50 text-gray-500 uppercase text-[11px]">
                        <th class="px-3 py-2 text-left">No. Nota</th><th class="px-3 py-2 text-left">Tanggal</th><th class="px-3 py-2 text-left">Mitra</th><th class="px-3 py-2 text-right">Tagihan Mitra</th><th class="px-3 py-2 text-right">Profit Stokis</th><th class="px-3 py-2 text-center">Status</th><th class="px-3 py-2 text-center">Aksi</th>
                    </tr></thead>
                    <tbody>${periodOrders.length === 0 ? '<tr><td colspan="7" class="py-8 text-center text-gray-400">Belum ada nota mitra di periode ini.</td></tr>' : periodOrders.map(o => `
                        <tr class="border-b border-gray-100 dark:border-gray-800">
                            <td class="px-3 py-2.5 font-mono font-bold">${esc(o.no_nota)}</td>
                            <td class="px-3 py-2.5 text-gray-500">${esc(o.tanggal)}</td>
                            <td class="px-3 py-2.5 font-bold">${esc(o.nama_mitra)}</td>
                            <td class="px-3 py-2.5 text-right font-bold">${rp(o.total_mitra)}</td>
                            <td class="px-3 py-2.5 text-right font-extrabold text-emerald-600">${rp(o.total_profit_stokis || 0)}</td>
                            <td class="px-3 py-2.5 text-center"><span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${o.status_bayar === 'lunas' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'}">${o.status_bayar === 'lunas' ? 'LUNAS' : 'BELUM LUNAS'}</span></td>
                            <td class="px-3 py-2.5 text-center">
                                ${o.status_bayar !== 'lunas' ? `<button onclick="FranchiseApp.markOrderLunas(${o.id})" class="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold cursor-pointer">Tandai Lunas</button>` : '<span class="text-emerald-600 font-bold text-[11px]">✓ Selesai</span>'}
                            </td>
                        </tr>`).join('')}
                    </tbody>
                </table></div>
            </div>`;
        }

        // Tab 4: Pantauan Omzet Semua Booth (Monitoring only, separate from Gudang cashflow)
        const periodTrx = cachedTrx.filter(t => filterByPeriod(t.tanggal));
        const totalOmzetBooth = periodTrx.reduce((s, t) => s + (Number(t.total_bayar) || 0), 0);
        const totalCupBooth = periodTrx.reduce((s, t) => s + (Number(t.jumlah) || 0), 0);
        return `
        <div class="glass-stat rounded-3xl p-5 border border-gray-200/80 dark:border-gray-800">
            <div class="flex items-center justify-between mb-3">
                <div>
                    <h3 class="font-bold text-sm text-gray-900 dark:text-white">Pantauan Performa Booth Mitra (Hanya Monitoring)</h3>
                    <p class="text-[11px] text-gray-500">Data ini adalah omzet penjualan minuman di booth mitra dan <b>tidak dicampur</b> ke kas Gudang Pusat.</p>
                </div>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div class="p-4 rounded-2xl bg-gray-50 dark:bg-gray-800/60">
                    <span class="text-[11px] font-bold uppercase text-gray-400">Total Omzet Semua Booth</span>
                    <div class="text-2xl font-extrabold text-gray-900 dark:text-white mt-1">${rp(totalOmzetBooth)}</div>
                </div>
                <div class="p-4 rounded-2xl bg-gray-50 dark:bg-gray-800/60">
                    <span class="text-[11px] font-bold uppercase text-gray-400">Total Cup Terjual</span>
                    <div class="text-2xl font-extrabold text-red-600 mt-1">${totalCupBooth.toLocaleString('id-ID')} Cup</div>
                </div>
            </div>
        </div>`;
    }

    async function submitKeuManual(e) {
        e.preventDefault();
        const payload = {
            tanggal: document.getElementById('km-tanggal').value,
            tipe: document.getElementById('km-tipe').value,
            kategori: document.getElementById('km-kategori').value,
            keterangan: document.getElementById('km-ket').value.trim(),
            nominal: Number(document.getElementById('km-nominal').value) || 0
        };
        const res = await apiFetch('/api/keuangan/manual', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        if (res && res.ok) {
            showToast('Catatan keuangan berhasil disimpan!', 'success');
            await fetchKeuManual();
            renderKeuanganPage();
        }
    }

    async function deleteKeuManual(id) {
        if (!confirm('Hapus catatan keuangan manual ini?')) return;
        const res = await apiFetch(`/api/keuangan/manual/${id}`, { method: 'DELETE' });
        if (res && res.ok) {
            showToast('Catatan dihapus.', 'success');
            await fetchKeuManual();
            renderKeuanganPage();
        }
    }

    function exportKeuanganCSV() {
        const isAdmin = getRole() === 'admin';
        const rows = buildCashflowRows(isAdmin);
        const lines = [['Tanggal', 'Keterangan', 'Sumber', 'Masuk', 'Keluar'].join(',')];
        rows.forEach(r => {
            lines.push([r.tanggal, `"${String(r.keterangan).replace(/"/g, '""')}"`, `"${r.sumber}"`, r.masuk, r.keluar].join(','));
        });
        const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Laporan_Keuangan_${isAdmin ? 'Gudang' : 'Booth'}_${todayISO()}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    }

    // ============================================================
    // 4. FILTER MULTI-MITRA DI HALAMAN PREDIKSI + 1-KLIK BELANJA
    // ============================================================
    async function enhancePrediksiHeader() {
        const page = document.getElementById('page-prediksi');
        if (!page) return;
        let bar = document.getElementById('prediksi-franchise-bar');
        if (!bar) {
            bar = document.createElement('div');
            bar.id = 'prediksi-franchise-bar';
            bar.className = 'mb-4 p-3.5 rounded-2xl bg-sky-50/80 dark:bg-sky-950/30 border border-sky-300 dark:border-sky-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3';
            page.insertBefore(bar, page.firstChild);
        }
        const isAdmin = getRole() === 'admin';
        if (isAdmin) await fetchMitraUsers();

        bar.innerHTML = `
            <div class="flex flex-wrap items-center gap-2.5 text-xs">
                <span class="font-bold text-sky-900 dark:text-sky-200 flex items-center gap-1.5">
                    <i class="fas fa-store text-sky-600"></i>
                    ${isAdmin ? 'Sumber Prediksi:' : `Prediksi Khusus Booth: ${esc(getUser().nama_booth || getUser().nama)}`}
                </span>
                ${isAdmin ? `
                <select id="prediksi-scope-filter" onchange="showToast('Menampilkan prediksi untuk: ' + this.options[this.selectedIndex].text, 'info')" class="rounded-xl px-3 py-1.5 text-xs font-bold ${CLS_EDITABLE}">
                    <option value="all">Semua Booth Mitra (Gabungan Gudang)</option>
                    ${stateMitraUsers.map(m => `<option value="mitra_${m.id}">Booth: ${esc(m.nama_booth || m.nama)}</option>`).join('')}
                </select>` : ''}
            </div>
            <button onclick="FranchiseApp.goBelanjaFromPrediksi()" class="bg-red-600 hover:bg-red-700 text-white font-bold px-4 py-2 rounded-xl text-xs flex items-center justify-center gap-1.5 shadow-sm cursor-pointer">
                <i class="fas fa-cart-plus"></i>
                ${isAdmin ? 'Bawa ke Belanja Supplier' : 'Bawa ke Order Bahan Pusat'}
            </button>`;
    }

    async function goBelanjaFromPrediksi() {
        activeBelanjaTab = 'utama';
        await window.showPage('belanja_bahan');
        await tarikDariPrediksi();
    }

    // Export public API
    window.FranchiseApp = {
        loadHargaFranchisePage,
        loadBelanjaPage,
        loadKeuanganPage,
        enhancePrediksiHeader,
        goBelanjaFromPrediksi,
        switchHargaTab(tab) {
            activeHargaTab = tab;
            renderHargaFranchisePage();
            if (tab === 'daftar') updateSimulasiGram();
        },
        openHargaModal,
        previewHargaModal,
        saveHargaForm,
        deleteHarga,
        updateSimulasiGram,
        setSimGram(g) {
            const inp = document.getElementById('sim-gram-input');
            if (inp) { inp.value = g; updateSimulasiGram(); }
        },
        onSelectMitraNota() {
            const sel = document.getElementById('nota-mitra-select');
            const inp = document.getElementById('nota-mitra-nama');
            if (sel && inp && sel.selectedIndex > 0) {
                inp.value = sel.options[sel.selectedIndex].getAttribute('data-nama') || '';
            }
        },
        toggleCustomGram,
        addNotaDraftItem,
        updateNotaDraftQty(idx, val) {
            if (notaDraftItems[idx]) notaDraftItems[idx].qty = Math.max(1, Number(val) || 1);
            renderHargaFranchisePage();
        },
        updateNotaDraftPrice(idx, val) {
            if (notaDraftItems[idx]) notaDraftItems[idx].harga_satuan_mitra = Math.max(0, Number(val) || 0);
            renderHargaFranchisePage();
        },
        removeNotaDraft(idx) {
            notaDraftItems.splice(idx, 1);
            renderHargaFranchisePage();
        },
        submitNotaMitra,
        printNota,
        doPrintNotaWindow,
        markOrderLunas,
        switchBelanjaTab(tab) {
            activeBelanjaTab = tab;
            renderBelanjaPage();
        },
        addBelanjaDraftItem,
        updateBelanjaDraft(idx, field, val) {
            if (belanjaDraftItems[idx]) belanjaDraftItems[idx][field] = Math.max(0, Number(val) || 0);
            renderBelanjaPage();
        },
        removeBelanjaDraft(idx) {
            belanjaDraftItems.splice(idx, 1);
            renderBelanjaPage();
        },
        tarikDariOrderMitra,
        tarikDariPrediksi,
        submitBelanja,
        deleteBelanja,
        switchKeuTab(tab) {
            activeKeuTab = tab;
            renderKeuanganPage();
        },
        setKeuPeriod(p) {
            activeKeuPeriod = p;
            renderKeuanganPage();
        },
        submitKeuManual,
        deleteKeuManual,
        exportKeuanganCSV
    };
})();
