import { query } from '../config/database.js';
import { getAuthUser } from '../utils/jwtHelper.js';

// ============================================================
// IN-MEMORY FALLBACK STORES (when MySQL is offline)
// ============================================================
let memHargaFranchise = [
    {
        id: 1,
        nama_bahan: 'Dark Choco',
        berat_paket_gram: 1000,
        harga_beli_supplier: 78000,
        harga_markup: 80000,
        jumlah_porsi: 22,
        harga_mitra_porsi: 4000,
        harga_half_kg: null,
        harga_quarter_kg: null,
        satuan: 'gr'
    },
    {
        id: 2,
        nama_bahan: 'Matcha',
        berat_paket_gram: 1000,
        harga_beli_supplier: 75000,
        harga_markup: 77000,
        jumlah_porsi: 22,
        harga_mitra_porsi: 4000,
        harga_half_kg: null,
        harga_quarter_kg: null,
        satuan: 'gr'
    },
    {
        id: 3,
        nama_bahan: 'Cappuchino',
        berat_paket_gram: 1000,
        harga_beli_supplier: 103800,
        harga_markup: 110000,
        jumlah_porsi: 22,
        harga_mitra_porsi: 5500,
        harga_half_kg: null,
        harga_quarter_kg: null,
        satuan: 'gr'
    }
];

let memOrders = [];
let memBelanja = [];
let memKeuanganManual = [];

let schemaInitialized = false;
async function ensureFranchiseTables() {
    if (schemaInitialized) return;
    schemaInitialized = true;
    try {
        await query(`
            CREATE TABLE IF NOT EXISTS franchise_harga_bahan (
                id INT AUTO_INCREMENT PRIMARY KEY,
                nama_bahan VARCHAR(150) NOT NULL,
                berat_paket_gram INT NOT NULL DEFAULT 1000,
                harga_beli_supplier DECIMAL(12,2) NOT NULL DEFAULT 0,
                harga_markup DECIMAL(12,2) NOT NULL DEFAULT 0,
                jumlah_porsi INT NOT NULL DEFAULT 22,
                harga_mitra_porsi DECIMAL(12,2) NOT NULL DEFAULT 0,
                harga_half_kg DECIMAL(12,2) NULL DEFAULT NULL,
                harga_quarter_kg DECIMAL(12,2) NULL DEFAULT NULL,
                satuan VARCHAR(20) NOT NULL DEFAULT 'gr',
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            )
        `);
        await query(`
            CREATE TABLE IF NOT EXISTS franchise_orders (
                id INT AUTO_INCREMENT PRIMARY KEY,
                no_nota VARCHAR(60) NOT NULL,
                tanggal DATE NOT NULL,
                mitra_id INT NULL,
                nama_mitra VARCHAR(150) NOT NULL,
                items_json LONGTEXT NOT NULL,
                total_mitra DECIMAL(14,2) NOT NULL DEFAULT 0,
                total_modal_supplier DECIMAL(14,2) NOT NULL DEFAULT 0,
                total_profit_stokis DECIMAL(14,2) NOT NULL DEFAULT 0,
                status_order VARCHAR(30) NOT NULL DEFAULT 'menunggu',
                status_bayar VARCHAR(30) NOT NULL DEFAULT 'belum_lunas',
                catatan TEXT NULL,
                created_by_role VARCHAR(20) DEFAULT 'admin',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);
        await query(`
            CREATE TABLE IF NOT EXISTS belanja_bahan (
                id INT AUTO_INCREMENT PRIMARY KEY,
                tanggal DATE NOT NULL,
                owner_role VARCHAR(20) NOT NULL DEFAULT 'admin',
                mitra_id INT NULL,
                sumber VARCHAR(40) NOT NULL DEFAULT 'manual',
                supplier_nama VARCHAR(150) NULL,
                items_json LONGTEXT NOT NULL,
                total_belanja DECIMAL(14,2) NOT NULL DEFAULT 0,
                catatan TEXT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);
        await query(`
            CREATE TABLE IF NOT EXISTS keuangan_manual (
                id INT AUTO_INCREMENT PRIMARY KEY,
                tanggal DATE NOT NULL,
                scope VARCHAR(20) NOT NULL DEFAULT 'gudang',
                mitra_id INT NULL,
                tipe VARCHAR(20) NOT NULL DEFAULT 'keluar',
                kategori VARCHAR(100) NOT NULL DEFAULT 'Operasional',
                keterangan VARCHAR(255) NOT NULL,
                nominal DECIMAL(14,2) NOT NULL DEFAULT 0,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // Seed 3 initial rows if empty
        const [cnt] = await query('SELECT COUNT(*) as c FROM franchise_harga_bahan');
        if (cnt[0] && cnt[0].c === 0) {
            for (const row of memHargaFranchise) {
                await query(
                    `INSERT INTO franchise_harga_bahan (nama_bahan, berat_paket_gram, harga_beli_supplier, harga_markup, jumlah_porsi, harga_mitra_porsi, satuan)
                     VALUES (?, ?, ?, ?, ?, ?, ?)`,
                    [row.nama_bahan, row.berat_paket_gram, row.harga_beli_supplier, row.harga_markup, row.jumlah_porsi, row.harga_mitra_porsi, row.satuan]
                );
            }
        }
    } catch (e) {
        // Fallback to memory if DB unavailable
    }
}

function computeHargaDerived(row) {
    const berat = Math.max(1, Number(row.berat_paket_gram) || 1000);
    const beli = Number(row.harga_beli_supplier) || 0;
    const markup = Number(row.harga_markup) || beli;
    const porsi = Math.max(1, Number(row.jumlah_porsi) || 1);
    const mitraPorsi = Number(row.harga_mitra_porsi) || 0;
    const modalPorsi = markup / porsi;
    const marginPorsi = mitraPorsi - modalPorsi;
    const hargaPaketMitra = mitraPorsi * porsi;
    const totalUntungPaket = hargaPaketMitra - beli;
    const hargaHalfKg = row.harga_half_kg != null && row.harga_half_kg !== '' ? Number(row.harga_half_kg) : Math.round(hargaPaketMitra * 0.5);
    const hargaQuarterKg = row.harga_quarter_kg != null && row.harga_quarter_kg !== '' ? Number(row.harga_quarter_kg) : Math.round(hargaPaketMitra * 0.25);

    return {
        ...row,
        berat_paket_gram: berat,
        harga_beli_supplier: beli,
        harga_markup: markup,
        jumlah_porsi: porsi,
        harga_mitra_porsi: mitraPorsi,
        modal_porsi: Math.round(modalPorsi * 100) / 100,
        margin_porsi: Math.round(marginPorsi * 100) / 100,
        harga_paket_mitra: Math.round(hargaPaketMitra),
        total_untung_paket: Math.round(totalUntungPaket),
        harga_half_kg_calc: hargaHalfKg,
        harga_quarter_kg_calc: hargaQuarterKg
    };
}

// ============================================================
// 1. HARGA & MARGIN FRANCHISE
// ============================================================
export async function listHargaFranchise(req, res) {
    await ensureFranchiseTables();
    const auth = getAuthUser(req);
    const isAdmin = auth && auth.role === 'admin';

    let rows = [];
    try {
        const [dbRows] = await query('SELECT * FROM franchise_harga_bahan ORDER BY id ASC');
        rows = dbRows || [];
    } catch (e) {
        rows = memHargaFranchise;
    }

    const enriched = rows.map(computeHargaDerived);

    // SECURITY: Hide supplier purchase price & stockist margin from non-admin users (Mitra/Kasir)
    if (!isAdmin) {
        return res.json(enriched.map(r => ({
            id: r.id,
            nama_bahan: r.nama_bahan,
            berat_paket_gram: r.berat_paket_gram,
            jumlah_porsi: r.jumlah_porsi,
            harga_mitra_porsi: r.harga_mitra_porsi,
            harga_paket_mitra: r.harga_paket_mitra,
            harga_half_kg_calc: r.harga_half_kg_calc,
            harga_quarter_kg_calc: r.harga_quarter_kg_calc,
            satuan: r.satuan
        })));
    }

    return res.json(enriched);
}

export async function createHargaFranchise(req, res) {
    await ensureFranchiseTables();
    const {
        nama_bahan = '',
        berat_paket_gram = 1000,
        harga_beli_supplier = 0,
        harga_markup = 0,
        jumlah_porsi = 22,
        harga_mitra_porsi = 0,
        harga_half_kg = null,
        harga_quarter_kg = null,
        satuan = 'gr'
    } = req.body || {};

    if (!nama_bahan.trim()) {
        return res.status(400).json({ error: 'Nama bahan baku wajib diisi' });
    }

    const halfVal = harga_half_kg !== null && harga_half_kg !== '' ? Number(harga_half_kg) : null;
    const quarterVal = harga_quarter_kg !== null && harga_quarter_kg !== '' ? Number(harga_quarter_kg) : null;

    try {
        const [result] = await query(
            `INSERT INTO franchise_harga_bahan
             (nama_bahan, berat_paket_gram, harga_beli_supplier, harga_markup, jumlah_porsi, harga_mitra_porsi, harga_half_kg, harga_quarter_kg, satuan)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [nama_bahan.trim(), Number(berat_paket_gram) || 1000, Number(harga_beli_supplier) || 0, Number(harga_markup) || 0, Number(jumlah_porsi) || 22, Number(harga_mitra_porsi) || 0, halfVal, quarterVal, satuan]
        );
        return res.status(201).json({ success: true, id: result.insertId });
    } catch (e) {
        const item = {
            id: Date.now(),
            nama_bahan: nama_bahan.trim(),
            berat_paket_gram: Number(berat_paket_gram) || 1000,
            harga_beli_supplier: Number(harga_beli_supplier) || 0,
            harga_markup: Number(harga_markup) || 0,
            jumlah_porsi: Number(jumlah_porsi) || 22,
            harga_mitra_porsi: Number(harga_mitra_porsi) || 0,
            harga_half_kg: halfVal,
            harga_quarter_kg: quarterVal,
            satuan
        };
        memHargaFranchise.push(item);
        return res.status(201).json({ success: true, id: item.id, data: computeHargaDerived(item) });
    }
}

export async function updateHargaFranchise(req, res) {
    await ensureFranchiseTables();
    const { id } = req.params;
    const {
        nama_bahan = '',
        berat_paket_gram = 1000,
        harga_beli_supplier = 0,
        harga_markup = 0,
        jumlah_porsi = 22,
        harga_mitra_porsi = 0,
        harga_half_kg = null,
        harga_quarter_kg = null,
        satuan = 'gr'
    } = req.body || {};

    const halfVal = harga_half_kg !== null && harga_half_kg !== '' ? Number(harga_half_kg) : null;
    const quarterVal = harga_quarter_kg !== null && harga_quarter_kg !== '' ? Number(harga_quarter_kg) : null;

    try {
        await query(
            `UPDATE franchise_harga_bahan
             SET nama_bahan = ?, berat_paket_gram = ?, harga_beli_supplier = ?, harga_markup = ?, jumlah_porsi = ?, harga_mitra_porsi = ?, harga_half_kg = ?, harga_quarter_kg = ?, satuan = ?
             WHERE id = ?`,
            [nama_bahan.trim(), Number(berat_paket_gram) || 1000, Number(harga_beli_supplier) || 0, Number(harga_markup) || 0, Number(jumlah_porsi) || 22, Number(harga_mitra_porsi) || 0, halfVal, quarterVal, satuan, id]
        );
        return res.json({ success: true });
    } catch (e) {
        const idx = memHargaFranchise.findIndex(x => String(x.id) === String(id));
        if (idx >= 0) {
            memHargaFranchise[idx] = {
                ...memHargaFranchise[idx],
                nama_bahan: nama_bahan.trim(),
                berat_paket_gram: Number(berat_paket_gram) || 1000,
                harga_beli_supplier: Number(harga_beli_supplier) || 0,
                harga_markup: Number(harga_markup) || 0,
                jumlah_porsi: Number(jumlah_porsi) || 22,
                harga_mitra_porsi: Number(harga_mitra_porsi) || 0,
                harga_half_kg: halfVal,
                harga_quarter_kg: quarterVal,
                satuan
            };
        }
        return res.json({ success: true });
    }
}

export async function deleteHargaFranchise(req, res) {
    await ensureFranchiseTables();
    const { id } = req.params;
    try {
        await query('DELETE FROM franchise_harga_bahan WHERE id = ?', [id]);
    } catch (e) {
        memHargaFranchise = memHargaFranchise.filter(x => String(x.id) !== String(id));
    }
    return res.json({ success: true });
}

// ============================================================
// 2. ORDER & NOTA MITRA
// ============================================================
export async function listOrders(req, res) {
    await ensureFranchiseTables();
    const auth = req.user || getAuthUser(req);
    const isMitra = auth && auth.role === 'mitra';

    let rows = [];
    try {
        if (isMitra) {
            const [dbRows] = await query('SELECT * FROM franchise_orders WHERE mitra_id = ? ORDER BY id DESC', [auth.id]);
            rows = dbRows || [];
        } else {
            const [dbRows] = await query('SELECT * FROM franchise_orders ORDER BY id DESC');
            rows = dbRows || [];
        }
    } catch (e) {
        rows = isMitra ? memOrders.filter(o => String(o.mitra_id) === String(auth.id)) : memOrders;
    }

    const parsed = rows.map(r => {
        let items = [];
        try { items = typeof r.items_json === 'string' ? JSON.parse(r.items_json) : (r.items_json || []); } catch {}
        const base = {
            id: r.id,
            no_nota: r.no_nota,
            tanggal: r.tanggal instanceof Date ? r.tanggal.toISOString().slice(0, 10) : String(r.tanggal || '').slice(0, 10),
            mitra_id: r.mitra_id,
            nama_mitra: r.nama_mitra,
            items: isMitra ? items.map(({ modal_supplier_subtotal, profit_margin, ...safe }) => safe) : items,
            total_mitra: Number(r.total_mitra) || 0,
            status_order: r.status_order || 'menunggu',
            status_bayar: r.status_bayar || 'belum_lunas',
            catatan: r.catatan || '',
            created_by_role: r.created_by_role || 'admin'
        };
        if (!isMitra) {
            base.total_modal_supplier = Number(r.total_modal_supplier) || 0;
            base.total_profit_stokis = Number(r.total_profit_stokis) || 0;
        }
        return base;
    });

    return res.json(parsed);
}

export async function createOrder(req, res) {
    await ensureFranchiseTables();
    const auth = req.user || getAuthUser(req);
    const isMitra = auth && auth.role === 'mitra';
    const {
        tanggal = new Date().toISOString().slice(0, 10),
        mitra_id = null,
        nama_mitra = '',
        items = [],
        status_order = 'selesai',
        status_bayar = 'belum_lunas',
        catatan = ''
    } = req.body || {};

    if (!Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ error: 'Minimal pilih 1 item bahan baku' });
    }

    // Load master prices to accurately compute supplier modal & profit
    let masterHarga = [];
    try {
        const [dbRows] = await query('SELECT * FROM franchise_harga_bahan');
        masterHarga = dbRows || [];
    } catch (e) {
        masterHarga = memHargaFranchise;
    }

    let totalMitra = 0;
    let totalModalSupplier = 0;

    const enrichedItems = items.map(it => {
        const qty = Math.max(1, Number(it.qty) || 1);
        const beratGram = Math.max(1, Number(it.berat_gram) || 1000);
        const hargaSatuanMitra = Number(it.harga_satuan_mitra) || 0;
        const subtotalMitra = Math.round(hargaSatuanMitra * qty);

        const ref = masterHarga.find(m => String(m.id) === String(it.bahan_id) || m.nama_bahan.toLowerCase() === String(it.nama_bahan || '').toLowerCase());
        const refBerat = ref ? Math.max(1, Number(ref.berat_paket_gram) || 1000) : 1000;
        const refBeli = ref ? (Number(ref.harga_beli_supplier) || 0) : 0;
        const modalSubtotal = Math.round((beratGram / refBerat) * refBeli * qty);
        const profitMargin = subtotalMitra - modalSubtotal;

        totalMitra += subtotalMitra;
        totalModalSupplier += modalSubtotal;

        return {
            bahan_id: it.bahan_id || (ref ? ref.id : null),
            nama_bahan: it.nama_bahan || (ref ? ref.nama_bahan : 'Bahan Baku'),
            kemasan_label: it.kemasan_label || `${beratGram} gr`,
            berat_gram: beratGram,
            qty,
            harga_satuan_mitra: hargaSatuanMitra,
            subtotal_mitra: subtotalMitra,
            modal_supplier_subtotal: modalSubtotal,
            profit_margin: profitMargin
        };
    });

    const totalProfit = totalMitra - totalModalSupplier;
    const noNota = `HT-${tanggal.replace(/-/g, '')}-${String(Math.floor(100 + Math.random() * 900))}`;
    const resolvedMitraId = isMitra ? auth.id : (mitra_id ? Number(mitra_id) : null);
    const resolvedMitraName = isMitra ? (auth.nama_booth || auth.nama || 'Mitra') : (nama_mitra || 'Mitra HALTEA');
    const resolvedStatusOrder = isMitra ? 'menunggu' : status_order;
    const resolvedStatusBayar = isMitra ? 'belum_lunas' : status_bayar;

    try {
        const [result] = await query(
            `INSERT INTO franchise_orders
             (no_nota, tanggal, mitra_id, nama_mitra, items_json, total_mitra, total_modal_supplier, total_profit_stokis, status_order, status_bayar, catatan, created_by_role)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [noNota, tanggal, resolvedMitraId, resolvedMitraName, JSON.stringify(enrichedItems), totalMitra, totalModalSupplier, totalProfit, resolvedStatusOrder, resolvedStatusBayar, catatan, auth?.role || 'admin']
        );
        return res.status(201).json({
            success: true,
            id: result.insertId,
            no_nota: noNota,
            total_mitra: totalMitra,
            total_profit_stokis: isMitra ? undefined : totalProfit
        });
    } catch (e) {
        const newOrder = {
            id: Date.now(),
            no_nota: noNota,
            tanggal,
            mitra_id: resolvedMitraId,
            nama_mitra: resolvedMitraName,
            items_json: JSON.stringify(enrichedItems),
            total_mitra: totalMitra,
            total_modal_supplier: totalModalSupplier,
            total_profit_stokis: totalProfit,
            status_order: resolvedStatusOrder,
            status_bayar: resolvedStatusBayar,
            catatan,
            created_by_role: auth?.role || 'admin'
        };
        memOrders.unshift(newOrder);
        return res.status(201).json({ success: true, id: newOrder.id, no_nota: noNota, total_mitra: totalMitra });
    }
}

export async function updateOrderStatus(req, res) {
    await ensureFranchiseTables();
    const { id } = req.params;
    const { status_order, status_bayar } = req.body || {};

    try {
        const [rows] = await query('SELECT * FROM franchise_orders WHERE id = ?', [id]);
        if (!rows[0]) return res.status(404).json({ error: 'Order tidak ditemukan' });
        const nextOrder = status_order || rows[0].status_order;
        const nextBayar = status_bayar || rows[0].status_bayar;
        await query('UPDATE franchise_orders SET status_order = ?, status_bayar = ? WHERE id = ?', [nextOrder, nextBayar, id]);
        return res.json({ success: true, status_order: nextOrder, status_bayar: nextBayar });
    } catch (e) {
        const ord = memOrders.find(x => String(x.id) === String(id));
        if (ord) {
            if (status_order) ord.status_order = status_order;
            if (status_bayar) ord.status_bayar = status_bayar;
        }
        return res.json({ success: true });
    }
}

export async function deleteOrder(req, res) {
    await ensureFranchiseTables();
    const { id } = req.params;
    try {
        await query('DELETE FROM franchise_orders WHERE id = ?', [id]);
    } catch (e) {
        memOrders = memOrders.filter(x => String(x.id) !== String(id));
    }
    return res.json({ success: true });
}

// ============================================================
// 3. BELANJA BAHAN BAKU
// ============================================================
export async function listBelanja(req, res) {
    await ensureFranchiseTables();
    const auth = req.user || getAuthUser(req);
    const isMitra = auth && auth.role === 'mitra';

    let rows = [];
    try {
        if (isMitra) {
            const [dbRows] = await query("SELECT * FROM belanja_bahan WHERE owner_role = 'mitra' AND mitra_id = ? ORDER BY id DESC", [auth.id]);
            rows = dbRows || [];
        } else {
            const [dbRows] = await query("SELECT * FROM belanja_bahan WHERE owner_role = 'admin' ORDER BY id DESC");
            rows = dbRows || [];
        }
    } catch (e) {
        rows = isMitra
            ? memBelanja.filter(b => b.owner_role === 'mitra' && String(b.mitra_id) === String(auth.id))
            : memBelanja.filter(b => b.owner_role === 'admin');
    }

    return res.json(rows.map(r => {
        let items = [];
        try { items = typeof r.items_json === 'string' ? JSON.parse(r.items_json) : (r.items_json || []); } catch {}
        return {
            id: r.id,
            tanggal: r.tanggal instanceof Date ? r.tanggal.toISOString().slice(0, 10) : String(r.tanggal || '').slice(0, 10),
            owner_role: r.owner_role,
            mitra_id: r.mitra_id,
            sumber: r.sumber,
            supplier_nama: r.supplier_nama || '',
            items,
            total_belanja: Number(r.total_belanja) || 0,
            catatan: r.catatan || ''
        };
    }));
}

export async function createBelanja(req, res) {
    await ensureFranchiseTables();
    const auth = req.user || getAuthUser(req);
    const ownerRole = auth?.role === 'mitra' ? 'mitra' : 'admin';
    const mitraId = ownerRole === 'mitra' ? auth.id : null;
    const {
        tanggal = new Date().toISOString().slice(0, 10),
        sumber = 'manual',
        supplier_nama = '',
        items = [],
        catatan = ''
    } = req.body || {};

    if (!Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ error: 'Daftar belanja tidak boleh kosong' });
    }

    let totalBelanja = 0;
    const cleanItems = items.map(it => {
        const qtyBeli = Math.max(0, Number(it.qty_beli) || 0);
        const hargaAktual = Math.max(0, Number(it.harga_aktual) || 0);
        const subtotal = Math.round(qtyBeli * hargaAktual);
        totalBelanja += subtotal;
        return {
            barang_id: it.barang_id || null,
            nama_bahan: it.nama_bahan || 'Bahan Baku',
            kemasan_label: it.kemasan_label || '1 kg',
            berat_gram: Number(it.berat_gram) || 1000,
            qty_saran: Number(it.qty_saran) || 0,
            qty_beli: qtyBeli,
            harga_estimasi: Number(it.harga_estimasi) || 0,
            harga_aktual: hargaAktual,
            subtotal
        };
    });

    try {
        const [result] = await query(
            `INSERT INTO belanja_bahan (tanggal, owner_role, mitra_id, sumber, supplier_nama, items_json, total_belanja, catatan)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [tanggal, ownerRole, mitraId, sumber, supplier_nama, JSON.stringify(cleanItems), totalBelanja, catatan]
        );

        // Automatically increase stock in `barang` if matching name or barang_id exists
        for (const it of cleanItems) {
            if (it.qty_beli > 0) {
                const addGram = it.qty_beli * (it.berat_gram || 1000);
                if (it.barang_id) {
                    await query('UPDATE barang SET stok_sekarang = stok_sekarang + ? WHERE id = ?', [addGram, it.barang_id]).catch(() => {});
                } else if (it.nama_bahan) {
                    await query('UPDATE barang SET stok_sekarang = stok_sekarang + ? WHERE LOWER(nama_barang) = LOWER(?) LIMIT 1', [addGram, it.nama_bahan]).catch(() => {});
                }
            }
        }

        return res.status(201).json({ success: true, id: result.insertId, total_belanja: totalBelanja });
    } catch (e) {
        const item = {
            id: Date.now(),
            tanggal,
            owner_role: ownerRole,
            mitra_id: mitraId,
            sumber,
            supplier_nama,
            items_json: JSON.stringify(cleanItems),
            total_belanja: totalBelanja,
            catatan
        };
        memBelanja.unshift(item);
        return res.status(201).json({ success: true, id: item.id, total_belanja: totalBelanja });
    }
}

export async function deleteBelanja(req, res) {
    await ensureFranchiseTables();
    const { id } = req.params;
    try {
        await query('DELETE FROM belanja_bahan WHERE id = ?', [id]);
    } catch (e) {
        memBelanja = memBelanja.filter(x => String(x.id) !== String(id));
    }
    return res.json({ success: true });
}

// ============================================================
// 4. KEUANGAN MANUAL (BIAYA OPERASIONAL / PEMASUKAN LAIN)
// ============================================================
export async function listKeuanganManual(req, res) {
    await ensureFranchiseTables();
    const auth = req.user || getAuthUser(req);
    const isMitra = auth && auth.role === 'mitra';

    let rows = [];
    try {
        if (isMitra) {
            const [dbRows] = await query("SELECT * FROM keuangan_manual WHERE scope = 'booth' AND mitra_id = ? ORDER BY tanggal DESC, id DESC", [auth.id]);
            rows = dbRows || [];
        } else {
            const [dbRows] = await query("SELECT * FROM keuangan_manual WHERE scope = 'gudang' ORDER BY tanggal DESC, id DESC");
            rows = dbRows || [];
        }
    } catch (e) {
        rows = isMitra
            ? memKeuanganManual.filter(k => k.scope === 'booth' && String(k.mitra_id) === String(auth.id))
            : memKeuanganManual.filter(k => k.scope === 'gudang');
    }

    return res.json(rows.map(r => ({
        id: r.id,
        tanggal: r.tanggal instanceof Date ? r.tanggal.toISOString().slice(0, 10) : String(r.tanggal || '').slice(0, 10),
        scope: r.scope,
        mitra_id: r.mitra_id,
        tipe: r.tipe,
        kategori: r.kategori,
        keterangan: r.keterangan,
        nominal: Number(r.nominal) || 0
    })));
}

export async function createKeuanganManual(req, res) {
    await ensureFranchiseTables();
    const auth = req.user || getAuthUser(req);
    const isMitra = auth && auth.role === 'mitra';
    const scope = isMitra ? 'booth' : 'gudang';
    const mitraId = isMitra ? auth.id : null;

    const {
        tanggal = new Date().toISOString().slice(0, 10),
        tipe = 'keluar',
        kategori = 'Operasional',
        keterangan = '',
        nominal = 0
    } = req.body || {};

    if (!keterangan.trim() || Number(nominal) <= 0) {
        return res.status(400).json({ error: 'Keterangan dan nominal wajib diisi' });
    }

    try {
        const [result] = await query(
            `INSERT INTO keuangan_manual (tanggal, scope, mitra_id, tipe, kategori, keterangan, nominal)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [tanggal, scope, mitraId, tipe === 'masuk' ? 'masuk' : 'keluar', kategori.trim() || 'Operasional', keterangan.trim(), Number(nominal)]
        );
        return res.status(201).json({ success: true, id: result.insertId });
    } catch (e) {
        const row = {
            id: Date.now(),
            tanggal,
            scope,
            mitra_id: mitraId,
            tipe: tipe === 'masuk' ? 'masuk' : 'keluar',
            kategori: kategori.trim() || 'Operasional',
            keterangan: keterangan.trim(),
            nominal: Number(nominal)
        };
        memKeuanganManual.unshift(row);
        return res.status(201).json({ success: true, id: row.id });
    }
}

export async function deleteKeuanganManual(req, res) {
    await ensureFranchiseTables();
    const { id } = req.params;
    try {
        await query('DELETE FROM keuangan_manual WHERE id = ?', [id]);
    } catch (e) {
        memKeuanganManual = memKeuanganManual.filter(x => String(x.id) !== String(id));
    }
    return res.json({ success: true });
}
