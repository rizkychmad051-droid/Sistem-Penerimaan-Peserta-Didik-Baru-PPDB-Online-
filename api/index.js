/**
 * Vercel Serverless API Handler + TiDB Cloud (MySQL-compatible)
 * Sistem Informasi PPDB Online
 */

const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const mysql = require("mysql2/promise");

const ROOT_DIR = path.resolve(__dirname, "..");

let pool = null;
let initPromise = null;

function getPool() {
    if (pool) return pool;

    const host = process.env.TIDB_HOST;
    const user = process.env.TIDB_USER;
    const password = process.env.TIDB_PASSWORD;
    const database = process.env.TIDB_DATABASE || "ppdb_db";
    const port = Number(process.env.TIDB_PORT) || 4000;

    if (!host || !user || !password) {
        throw new Error(
            "Konfigurasi TiDB belum lengkap. Pastikan environment variables TIDB_HOST, TIDB_USER, TIDB_PASSWORD, dan TIDB_DATABASE sudah diisi."
        );
    }

    pool = mysql.createPool({
        host,
        port,
        user,
        password,
        database,
        waitForConnections: true,
        connectionLimit: 5,
        enableKeepAlive: true,
        ssl: {
            minVersion: "TLSv1.2",
            rejectUnauthorized: process.env.TIDB_SSL_REJECT_UNAUTHORIZED !== "false"
        }
    });

    return pool;
}

function loadSeedData() {
    const mockPath = path.join(ROOT_DIR, "js", "mock-data.js");
    const code = fs.readFileSync(mockPath, "utf8");
    const sandbox = {};
    vm.createContext(sandbox);
    vm.runInContext(
        code + "\n;this.__SEED__ = { INITIAL_QUOTAS, INITIAL_SETTINGS, FULL_INITIAL_DATA };",
        sandbox
    );
    return sandbox.__SEED__;
}

function formatPendaftarRow(row) {
    if (!row) return null;
    let berkas = {};
    try {
        berkas = row.berkas ? JSON.parse(row.berkas) : {};
    } catch {
        berkas = {};
    }
    return {
        ...row,
        jarakMeter: Number(row.jarakMeter) || 0,
        nilaiRapor: Number(row.nilaiRapor) || 0,
        nilaiPrestasi: Number(row.nilaiPrestasi) || 0,
        skorAkhir: Number(row.skorAkhir) || 0,
        rankingJalur: row.rankingJalur !== null && row.rankingJalur !== undefined ? Number(row.rankingJalur) : undefined,
        berkas
    };
}

const INSERT_PENDAFTAR_SQL = `
    INSERT INTO pendaftar (
        id, noDaftar, nama, nisn, nik, jenisKelamin, tempatLahir, tanggalLahir,
        asalSekolah, jalur, jarakMeter, nilaiRapor, nilaiPrestasi, skorAkhir,
        statusVerifikasi, statusSeleksi, rankingJalur, tanggalDaftar,
        telepon, alamat, namaOrtu, pekerjaanOrtu, catatanVerifikasi, berkas
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`;

async function seedDatabase(forceReset = false) {
    const db = getPool();

    const [[userCountRow]] = await db.execute("SELECT COUNT(*) AS cnt FROM users");
    if (userCountRow.cnt === 0) {
        await db.execute(
            "INSERT INTO users (email, password, nama, role, avatar) VALUES (?, ?, ?, ?, ?)",
            ["rizky123@gmail.com", "admin123", "Rizky Achmad", "Ketua Panitia PPDB", ""]
        );
    } else {
        await db.execute(
            "UPDATE users SET email = 'rizky123@gmail.com', nama = 'Rizky Achmad', avatar = '' WHERE LOWER(email) IN ('admin@ppdb.sch.id', 'rizky123@gmail.com')"
        );
    }

    const [[countRow]] = await db.execute("SELECT COUNT(*) AS cnt FROM pendaftar");
    if (!forceReset && countRow.cnt > 0) {
        return;
    }

    const seed = loadSeedData();
    const conn = await db.getConnection();
    try {
        await conn.beginTransaction();
        await conn.execute("DELETE FROM pendaftar");
        await conn.execute("DELETE FROM quotas");
        await conn.execute("DELETE FROM settings");
        await conn.execute("DELETE FROM logs");

        for (const p of seed.FULL_INITIAL_DATA) {
            await conn.execute(INSERT_PENDAFTAR_SQL, [
                p.id,
                p.noDaftar,
                p.nama,
                p.nisn,
                p.nik || "",
                p.jenisKelamin || "Laki-laki",
                p.tempatLahir || "Jakarta",
                p.tanggalLahir || "2008-01-01",
                p.asalSekolah,
                p.jalur,
                Number(p.jarakMeter) || 500,
                Number(p.nilaiRapor) || 0,
                Number(p.nilaiPrestasi) || 0,
                Number(p.skorAkhir) || 0,
                p.statusVerifikasi || "Menunggu",
                p.statusSeleksi || "Menunggu",
                p.rankingJalur !== undefined ? p.rankingJalur : null,
                p.tanggalDaftar || new Date().toISOString().replace("T", " ").substring(0, 16),
                p.telepon || "-",
                p.alamat || "-",
                p.namaOrtu || "-",
                p.pekerjaanOrtu || "-",
                p.catatanVerifikasi || "",
                JSON.stringify(p.berkas || {})
            ]);
        }

        const q = seed.INITIAL_QUOTAS;
        await conn.execute(
            "INSERT INTO quotas (id, total, zonasi, prestasi, afirmasi, perpindahan) VALUES (1, ?, ?, ?, ?, ?)",
            [q.total, q.zonasi, q.prestasi, q.afirmasi, q.perpindahan]
        );

        await conn.execute("INSERT INTO settings (id, data) VALUES (1, ?)", [
            JSON.stringify(seed.INITIAL_SETTINGS)
        ]);

        const nowStr = new Date().toLocaleString("id-ID");
        await conn.execute("INSERT INTO logs (action, time, user) VALUES (?, ?, ?)", [
            "Inisialisasi Database TiDB PPDB",
            nowStr,
            "Sistem"
        ]);
        await conn.execute("INSERT INTO logs (action, time, user) VALUES (?, ?, ?)", [
            `Import ${seed.FULL_INITIAL_DATA.length} Data Calon Siswa Awal`,
            nowStr,
            "Panitia PPDB"
        ]);

        await conn.commit();
    } catch (err) {
        await conn.rollback();
        throw err;
    } finally {
        conn.release();
    }
}

async function ensureInitialized() {
    if (initPromise) return initPromise;

    initPromise = (async () => {
        const db = getPool();

        await db.execute(`
            CREATE TABLE IF NOT EXISTS pendaftar (
                id VARCHAR(64) PRIMARY KEY,
                noDaftar VARCHAR(32) UNIQUE NOT NULL,
                nama VARCHAR(191) NOT NULL,
                nisn VARCHAR(20) NOT NULL,
                nik VARCHAR(32) DEFAULT '',
                jenisKelamin VARCHAR(32) DEFAULT 'Laki-laki',
                tempatLahir VARCHAR(100) DEFAULT 'Jakarta',
                tanggalLahir VARCHAR(20) DEFAULT '2008-01-01',
                asalSekolah VARCHAR(191) NOT NULL,
                jalur VARCHAR(32) NOT NULL,
                jarakMeter INT DEFAULT 500,
                nilaiRapor DOUBLE DEFAULT 0,
                nilaiPrestasi DOUBLE DEFAULT 0,
                skorAkhir DOUBLE DEFAULT 0,
                statusVerifikasi VARCHAR(32) DEFAULT 'Menunggu',
                statusSeleksi VARCHAR(32) DEFAULT 'Menunggu',
                rankingJalur INT NULL,
                tanggalDaftar VARCHAR(32) NOT NULL,
                telepon VARCHAR(32) DEFAULT '-',
                alamat TEXT,
                namaOrtu VARCHAR(191) DEFAULT '-',
                pekerjaanOrtu VARCHAR(191) DEFAULT '-',
                catatanVerifikasi TEXT,
                berkas TEXT,
                createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await db.execute(`
            CREATE TABLE IF NOT EXISTS quotas (
                id INT PRIMARY KEY,
                total INT NOT NULL,
                zonasi INT NOT NULL,
                prestasi INT NOT NULL,
                afirmasi INT NOT NULL,
                perpindahan INT NOT NULL
            )
        `);

        await db.execute(`
            CREATE TABLE IF NOT EXISTS settings (
                id INT PRIMARY KEY,
                data LONGTEXT NOT NULL
            )
        `);

        await db.execute(`
            CREATE TABLE IF NOT EXISTS logs (
                id INT AUTO_INCREMENT PRIMARY KEY,
                action TEXT NOT NULL,
                time VARCHAR(64) NOT NULL,
                user VARCHAR(100) NOT NULL
            )
        `);

        await db.execute(`
            CREATE TABLE IF NOT EXISTS users (
                id INT AUTO_INCREMENT PRIMARY KEY,
                email VARCHAR(191) UNIQUE NOT NULL,
                password VARCHAR(191) NOT NULL,
                nama VARCHAR(191) NOT NULL,
                role VARCHAR(100) NOT NULL,
                avatar TEXT
            )
        `);

        await seedDatabase(false);
    })().catch((err) => {
        initPromise = null;
        throw err;
    });

    return initPromise;
}

// --- Database Helpers ---
async function addLog(action, user = "Admin Panitia") {
    const db = getPool();
    const time = new Date().toLocaleString("id-ID");
    await db.execute("INSERT INTO logs (action, time, user) VALUES (?, ?, ?)", [action, time, user]);
    const [rows] = await db.execute("SELECT id FROM logs ORDER BY id DESC LIMIT 1 OFFSET 50");
    if (rows.length > 0) {
        await db.execute("DELETE FROM logs WHERE id <= ?", [rows[0].id]);
    }
}

async function getAllPendaftar() {
    const db = getPool();
    const [rows] = await db.execute("SELECT * FROM pendaftar ORDER BY createdAt DESC, id DESC");
    return rows.map(formatPendaftarRow);
}

async function getQuotas() {
    const db = getPool();
    const [rows] = await db.execute("SELECT total, zonasi, prestasi, afirmasi, perpindahan FROM quotas WHERE id = 1");
    return rows[0] || { total: 300, zonasi: 150, prestasi: 90, afirmasi: 45, perpindahan: 15 };
}

async function getSettings() {
    const db = getPool();
    const [rows] = await db.execute("SELECT data FROM settings WHERE id = 1");
    return rows[0] ? JSON.parse(rows[0].data) : {};
}

async function getLogs() {
    const db = getPool();
    const [rows] = await db.execute("SELECT id, action, time, user FROM logs ORDER BY id DESC LIMIT 50");
    return rows;
}

async function getBootstrapData() {
    const [pendaftar, quotas, settings, logs] = await Promise.all([
        getAllPendaftar(),
        getQuotas(),
        getSettings(),
        getLogs()
    ]);
    return { pendaftar, quotas, settings, logs };
}

// --- Validator Peserta Pendaftar ---
const ALLOWED_JALUR = ["Zonasi", "Prestasi", "Afirmasi", "Perpindahan"];
const ALLOWED_JK = ["Laki-laki", "Perempuan"];

async function validatePendaftarData(data, { isUpdate = false, existingId = null } = {}) {
    const db = getPool();
    const errors = {};

    const nama = (data.nama || "").trim();
    if (!isUpdate || data.nama !== undefined) {
        if (nama.length < 3 || /^\d+$/.test(nama)) {
            errors.nama = "Nama lengkap minimal 3 huruf dan tidak boleh hanya angka.";
        }
    }

    const nisn = (data.nisn || "").trim();
    if (!isUpdate || data.nisn !== undefined) {
        if (!/^\d{10}$/.test(nisn)) {
            errors.nisn = "NISN wajib terdiri dari tepat 10 digit angka.";
        } else {
            const [dupRows] = existingId
                ? await db.execute("SELECT noDaftar FROM pendaftar WHERE nisn = ? AND id != ?", [nisn, existingId])
                : await db.execute("SELECT noDaftar FROM pendaftar WHERE nisn = ?", [nisn]);
            if (dupRows.length > 0) {
                errors.nisn = `NISN ${nisn} sudah terdaftar (No. Daftar: ${dupRows[0].noDaftar}).`;
            }
        }
    }

    const nik = (data.nik || "").trim();
    if (nik !== "") {
        if (!/^\d{16}$/.test(nik)) {
            errors.nik = "NIK harus terdiri dari tepat 16 digit angka.";
        } else {
            const [dupNik] = existingId
                ? await db.execute("SELECT noDaftar FROM pendaftar WHERE nik = ? AND id != ?", [nik, existingId])
                : await db.execute("SELECT noDaftar FROM pendaftar WHERE nik = ?", [nik]);
            if (dupNik.length > 0) {
                errors.nik = `NIK ${nik} sudah terdaftar pada pendaftar lain (No. Daftar: ${dupNik[0].noDaftar}).`;
            }
        }
    }

    if (!isUpdate || data.jenisKelamin !== undefined) {
        const jk = data.jenisKelamin || "Laki-laki";
        if (!ALLOWED_JK.includes(jk)) {
            errors.jenisKelamin = "Jenis kelamin harus Laki-laki atau Perempuan.";
        }
    }

    if (!isUpdate || data.tanggalLahir !== undefined) {
        const tglStr = data.tanggalLahir || "2008-01-01";
        const tgl = new Date(tglStr);
        const now = new Date();
        if (Number.isNaN(tgl.getTime())) {
            errors.tanggalLahir = "Format tanggal lahir tidak valid.";
        } else if (tgl > now) {
            errors.tanggalLahir = "Tanggal lahir tidak boleh di masa depan.";
        } else {
            const age = (now - tgl) / (1000 * 60 * 60 * 24 * 365.25);
            if (age < 12 || age > 22) {
                errors.tanggalLahir = "Usia calon siswa harus antara 12 hingga 22 tahun.";
            }
        }
    }

    if (!isUpdate || data.asalSekolah !== undefined) {
        const asal = (data.asalSekolah || "").trim();
        if (asal.length < 3) {
            errors.asalSekolah = "Asal sekolah wajib diisi minimal 3 karakter.";
        }
    }

    if (!isUpdate || data.jalur !== undefined) {
        const jalur = data.jalur || "Zonasi";
        if (!ALLOWED_JALUR.includes(jalur)) {
            errors.jalur = "Jalur pendaftaran tidak valid.";
        }
    }

    if (!isUpdate || data.jarakMeter !== undefined) {
        const jarak = Number(data.jarakMeter);
        if (Number.isNaN(jarak) || jarak < 0 || jarak > 100000) {
            errors.jarakMeter = "Jarak domisili harus antara 0 hingga 100.000 meter.";
        }
    }

    if (!isUpdate || data.nilaiRapor !== undefined) {
        const rapor = Number(data.nilaiRapor);
        if (Number.isNaN(rapor) || rapor < 0 || rapor > 100) {
            errors.nilaiRapor = "Nilai rapor harus berada pada rentang 0 sampai 100.";
        }
    }

    if (data.nilaiPrestasi !== undefined && data.nilaiPrestasi !== "") {
        const prestasi = Number(data.nilaiPrestasi);
        if (Number.isNaN(prestasi) || prestasi < 0 || prestasi > 30) {
            errors.nilaiPrestasi = "Nilai prestasi harus berada pada rentang 0 sampai 30.";
        }
    }

    if (data.telepon !== undefined && data.telepon !== "" && data.telepon !== "-") {
        const telpClean = String(data.telepon).replace(/[\s-]/g, "");
        if (!/^(\+62|62|0)[0-9]{8,13}$/.test(telpClean)) {
            errors.telepon = "Nomor telepon harus berupa 9–15 digit angka (diawali 0, 62, atau +62).";
        }
    }

    const errorList = Object.values(errors);
    return {
        valid: errorList.length === 0,
        errors,
        message: errorList.length > 0 ? errorList[0] : null
    };
}

function auditPendaftarEligibility(student) {
    const tgl = new Date(student.tanggalLahir || "");
    const age = Number.isNaN(tgl.getTime()) ? 0 : (new Date() - tgl) / (1000 * 60 * 60 * 24 * 365.25);
    const checks = [
        { key: "nisn", label: "Format NISN 10 digit angka", passed: /^\d{10}$/.test(student.nisn || "") },
        { key: "nik", label: "Format NIK 16 digit angka", passed: !student.nik || /^\d{16}$/.test(student.nik) },
        { key: "usia", label: "Usia memenuhi syarat (12–22 tahun)", passed: age >= 12 && age <= 22 },
        { key: "rapor", label: "Nilai rapor memenuhi standar minimal (>= 70)", passed: Number(student.nilaiRapor) >= 70 },
        { key: "asalSekolah", label: "Asal sekolah terisi", passed: Boolean(student.asalSekolah && student.asalSekolah.trim().length >= 3) }
    ];
    return {
        id: student.id,
        noDaftar: student.noDaftar,
        nama: student.nama,
        eligible: checks.every(c => c.passed),
        checks
    };
}

async function recalculateSelectionInDb() {
    const db = getPool();
    const [all, quotas] = await Promise.all([getAllPendaftar(), getQuotas()]);

    const jalurGroups = { Zonasi: [], Prestasi: [], Afirmasi: [], Perpindahan: [] };
    all.forEach(p => {
        if (jalurGroups[p.jalur]) jalurGroups[p.jalur].push(p);
    });

    jalurGroups.Zonasi.sort((a, b) => {
        if (a.statusVerifikasi !== b.statusVerifikasi) {
            if (a.statusVerifikasi === "Terverifikasi") return -1;
            if (b.statusVerifikasi === "Terverifikasi") return 1;
        }
        if (a.jarakMeter !== b.jarakMeter) return a.jarakMeter - b.jarakMeter;
        return b.skorAkhir - a.skorAkhir;
    });

    for (const j of ["Prestasi", "Afirmasi", "Perpindahan"]) {
        jalurGroups[j].sort((a, b) => {
            if (a.statusVerifikasi !== b.statusVerifikasi) {
                if (a.statusVerifikasi === "Terverifikasi") return -1;
                if (b.statusVerifikasi === "Terverifikasi") return 1;
            }
            return b.skorAkhir - a.skorAkhir;
        });
    }

    const kuotaMap = {
        Zonasi: quotas.zonasi,
        Prestasi: quotas.prestasi,
        Afirmasi: quotas.afirmasi,
        Perpindahan: quotas.perpindahan
    };

    const conn = await db.getConnection();
    try {
        await conn.beginTransaction();
        for (const [jalur, list] of Object.entries(jalurGroups)) {
            const limit = kuotaMap[jalur] || 20;
            const cadanganLimit = limit + Math.ceil(limit * 0.3);
            for (let idx = 0; idx < list.length; idx++) {
                const p = list[idx];
                const rank = idx + 1;
                p.rankingJalur = rank;
                if (p.statusVerifikasi === "Ditolak") {
                    p.statusSeleksi = "Tidak Diterima";
                } else if (p.statusVerifikasi === "Menunggu") {
                    p.statusSeleksi = "Menunggu";
                } else if (rank <= limit) {
                    p.statusSeleksi = "Diterima";
                } else if (rank <= cadanganLimit) {
                    p.statusSeleksi = "Cadangan";
                } else {
                    p.statusSeleksi = "Tidak Diterima";
                }
                await conn.execute(
                    "UPDATE pendaftar SET rankingJalur = ?, statusSeleksi = ? WHERE id = ?",
                    [p.rankingJalur, p.statusSeleksi, p.id]
                );
            }
        }
        await conn.commit();
    } catch (err) {
        await conn.rollback();
        throw err;
    } finally {
        conn.release();
    }
    return getAllPendaftar();
}

function sendJSON(res, statusCode, payload) {
    res.statusCode = statusCode;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.end(JSON.stringify(payload));
}

async function parseJsonBody(req) {
    if (req.body && typeof req.body === "object") {
        return req.body;
    }
    return new Promise((resolve, reject) => {
        let raw = "";
        req.on("data", (chunk) => {
            raw += chunk;
            if (raw.length > 5 * 1024 * 1024) {
                reject(new Error("Payload too large"));
            }
        });
        req.on("end", () => {
            if (!raw) return resolve({});
            try {
                resolve(JSON.parse(raw));
            } catch {
                reject(new Error("Invalid JSON body"));
            }
        });
        req.on("error", reject);
    });
}

module.exports = async (req, res) => {
    try {
        const urlObj = new URL(req.url, `https://${req.headers.host || "localhost"}`);
        const pathname = urlObj.pathname;
        const method = req.method.toUpperCase();

        await ensureInitialized();
        const db = getPool();

        if (method === "GET" && pathname === "/api/health") {
            await db.execute("SELECT 1");
            return sendJSON(res, 200, { ok: true, database: "tidb", host: process.env.TIDB_HOST });
        }

        if (method === "GET" && pathname === "/api/bootstrap") {
            return sendJSON(res, 200, await getBootstrapData());
        }

        if (method === "POST" && pathname === "/api/auth/login") {
            const body = await parseJsonBody(req);
            const cleanEmail = (body.email || "").trim().toLowerCase();
            const password = body.password || "";
            const [users] = await db.execute(
                "SELECT email, nama, role, avatar FROM users WHERE (LOWER(email) = ? OR (? = 'admin' AND LOWER(email) = 'rizky123@gmail.com')) AND password = ?",
                [cleanEmail, cleanEmail, password]
            );
            if (users.length === 0) {
                return sendJSON(res, 401, {
                    error: "Email atau password yang Anda masukkan salah. Gunakan rizky123@gmail.com / admin123"
                });
            }
            return sendJSON(res, 200, {
                ...users[0],
                loginAt: new Date().toISOString()
            });
        }

        if (method === "POST" && pathname === "/api/siswa/login") {
            const body = await parseJsonBody(req);
            const identifier = (body.identifier || "").trim();
            if (!identifier) {
                return sendJSON(res, 400, { error: "Masukkan NISN atau Nomor Pendaftaran." });
            }
            const [rows] = await db.execute(
                "SELECT * FROM pendaftar WHERE nisn = ? OR noDaftar = ? LIMIT 1",
                [identifier, identifier]
            );
            if (rows.length === 0) {
                return sendJSON(res, 404, {
                    error: "Data calon siswa tidak ditemukan. Periksa kembali NISN / Nomor Pendaftaran Anda atau daftar baru."
                });
            }
            return sendJSON(res, 200, formatPendaftarRow(rows[0]));
        }

        if (method === "GET" && pathname === "/api/pendaftar") {
            return sendJSON(res, 200, await getAllPendaftar());
        }

        if (method === "POST" && pathname === "/api/pendaftar/validate") {
            const data = await parseJsonBody(req);
            const result = await validatePendaftarData(data, {
                isUpdate: Boolean(data.isUpdate),
                existingId: data.existingId || null
            });
            return sendJSON(res, result.valid ? 200 : 400, result);
        }

        if (method === "POST" && pathname === "/api/pendaftar") {
            const settings = await getSettings();
            if (settings && settings.statusPendaftaran === "Tutup") {
                return sendJSON(res, 403, { error: "Pendaftaran PPDB saat ini sedang ditutup oleh panitia." });
            }

            const data = await parseJsonBody(req);
            const validation = await validatePendaftarData(data, { isUpdate: false });
            if (!validation.valid) {
                const isDup = validation.errors.nisn && validation.errors.nisn.includes("sudah terdaftar");
                return sendJSON(res, isDup ? 409 : 400, {
                    error: validation.message,
                    fieldErrors: validation.errors
                });
            }

            const [[countRow]] = await db.execute("SELECT COUNT(*) AS cnt FROM pendaftar");
            let nextNum = Number(countRow.cnt) + 1;
            let padNum = String(nextNum).padStart(3, "0");
            let newId = `PPDB-2026-${padNum}`;
            let noDaftar = `202601${padNum}`;

            while (true) {
                const [existing] = await db.execute(
                    "SELECT 1 FROM pendaftar WHERE id = ? OR noDaftar = ? LIMIT 1",
                    [newId, noDaftar]
                );
                if (existing.length === 0) break;
                nextNum++;
                padNum = String(nextNum).padStart(3, "0");
                newId = `PPDB-2026-${padNum}`;
                noDaftar = `202601${padNum}`;
            }

            const rapor = parseFloat(data.nilaiRapor) || 0;
            const prestasi = parseFloat(data.nilaiPrestasi) || 0;
            const jalur = data.jalur || "Zonasi";
            const skorAkhir = jalur === "Prestasi" ? parseFloat((rapor + prestasi).toFixed(2)) : rapor;
            const tanggalDaftar = new Date().toISOString().replace("T", " ").substring(0, 16);
            const berkas = {
                kartuKeluarga: { status: "Menunggu", verified: false },
                aktaKelahiran: { status: "Menunggu", verified: false },
                ijazahSkl: { status: "Menunggu", verified: false },
                kartuIdentitas: { status: "Menunggu", verified: false },
                sertifikatPrestasi: { status: jalur === "Prestasi" ? "Menunggu" : "N/A", verified: false }
            };

            await db.execute(INSERT_PENDAFTAR_SQL, [
                newId,
                noDaftar,
                (data.nama || "").trim(),
                (data.nisn || "").trim(),
                data.nik ? data.nik.trim() : "",
                data.jenisKelamin || "Laki-laki",
                data.tempatLahir || "Jakarta",
                data.tanggalLahir || "2008-01-01",
                (data.asalSekolah || "").trim(),
                jalur,
                parseInt(data.jarakMeter, 10) || 500,
                rapor,
                prestasi,
                skorAkhir,
                "Menunggu",
                "Menunggu",
                null,
                tanggalDaftar,
                data.telepon || "-",
                data.alamat || "-",
                data.namaOrtu || "-",
                data.pekerjaanOrtu || "-",
                "Pendaftar baru belum diverifikasi.",
                JSON.stringify(berkas)
            ]);

            await addLog(`Menambahkan calon siswa baru: ${(data.nama || "").trim()} (${noDaftar})`);
            const [createdRows] = await db.execute("SELECT * FROM pendaftar WHERE id = ?", [newId]);
            return sendJSON(res, 201, formatPendaftarRow(createdRows[0]));
        }

        const pendaftarMatch = pathname.match(/^\/api\/pendaftar\/([^/]+)$/);
        if (pendaftarMatch) {
            const id = decodeURIComponent(pendaftarMatch[1]);
            const [rows] = await db.execute("SELECT * FROM pendaftar WHERE id = ?", [id]);
            if (rows.length === 0) return sendJSON(res, 404, { error: "Pendaftar tidak ditemukan" });
            const existing = rows[0];

            if (method === "PUT") {
                const fields = await parseJsonBody(req);
                const validation = await validatePendaftarData(fields, { isUpdate: true, existingId: id });
                if (!validation.valid) {
                    return sendJSON(res, 400, {
                        error: validation.message,
                        fieldErrors: validation.errors
                    });
                }
                const current = formatPendaftarRow(existing);
                const rapor = fields.nilaiRapor !== undefined ? parseFloat(fields.nilaiRapor) : current.nilaiRapor;
                const prestasi = fields.nilaiPrestasi !== undefined ? parseFloat(fields.nilaiPrestasi) : current.nilaiPrestasi;
                const jalur = fields.jalur || current.jalur;
                const skorAkhir = jalur === "Prestasi" ? parseFloat((rapor + prestasi).toFixed(2)) : rapor;

                const merged = { ...current, ...fields, nilaiRapor: rapor, nilaiPrestasi: prestasi, skorAkhir };

                await db.execute(
                    `UPDATE pendaftar SET
                        nama = ?, nisn = ?, nik = ?, jenisKelamin = ?, tempatLahir = ?, tanggalLahir = ?,
                        asalSekolah = ?, jalur = ?, jarakMeter = ?, nilaiRapor = ?, nilaiPrestasi = ?, skorAkhir = ?,
                        statusVerifikasi = ?, statusSeleksi = ?, telepon = ?, alamat = ?, namaOrtu = ?, pekerjaanOrtu = ?,
                        catatanVerifikasi = ?, berkas = ?
                    WHERE id = ?`,
                    [
                        merged.nama,
                        merged.nisn,
                        merged.nik || "",
                        merged.jenisKelamin,
                        merged.tempatLahir,
                        merged.tanggalLahir,
                        merged.asalSekolah,
                        merged.jalur,
                        parseInt(merged.jarakMeter, 10) || 0,
                        merged.nilaiRapor,
                        merged.nilaiPrestasi,
                        merged.skorAkhir,
                        merged.statusVerifikasi,
                        merged.statusSeleksi,
                        merged.telepon,
                        merged.alamat,
                        merged.namaOrtu,
                        merged.pekerjaanOrtu,
                        merged.catatanVerifikasi || "",
                        JSON.stringify(merged.berkas || {}),
                        id
                    ]
                );

                await addLog(`Mengubah data calon siswa: ${current.nama} (${current.noDaftar})`);
                const [updatedRows] = await db.execute("SELECT * FROM pendaftar WHERE id = ?", [id]);
                return sendJSON(res, 200, formatPendaftarRow(updatedRows[0]));
            }

            if (method === "DELETE") {
                await db.execute("DELETE FROM pendaftar WHERE id = ?", [id]);
                await addLog(`Menghapus data calon siswa: ${existing.nama} (${existing.noDaftar})`);
                return sendJSON(res, 200, { deleted: true });
            }
        }

        const auditMatch = pathname.match(/^\/api\/pendaftar\/([^/]+)\/audit$/);
        if (method === "GET" && auditMatch) {
            const id = decodeURIComponent(auditMatch[1]);
            const [rows] = await db.execute("SELECT * FROM pendaftar WHERE id = ?", [id]);
            if (rows.length === 0) return sendJSON(res, 404, { error: "Pendaftar tidak ditemukan" });
            return sendJSON(res, 200, auditPendaftarEligibility(formatPendaftarRow(rows[0])));
        }

        const verifyMatch = pathname.match(/^\/api\/pendaftar\/([^/]+)\/verify$/);
        if (method === "POST" && verifyMatch) {
            const id = decodeURIComponent(verifyMatch[1]);
            const [rows] = await db.execute("SELECT * FROM pendaftar WHERE id = ?", [id]);
            if (rows.length === 0) return sendJSON(res, 404, { error: "Pendaftar tidak ditemukan" });

            const body = await parseJsonBody(req);
            const student = formatPendaftarRow(rows[0]);
            const statusVerif = body.statusVerifikasi;
            let catatan = (body.catatan || "").trim();
            if (!catatan || (statusVerif === "Terverifikasi" && catatan === "Pendaftar baru belum diverifikasi.")) {
                catatan = statusVerif === "Terverifikasi"
                    ? "Semua berkas persyaratan valid."
                    : "Berkas tidak memenuhi kriteria persyaratan.";
            }

            const berkas = student.berkas || {};
            for (const [key, isVerified] of Object.entries(body.berkasChecklist || {})) {
                berkas[key] = {
                    status: isVerified ? "Valid" : (statusVerif === "Ditolak" ? "Ditolak" : "Menunggu"),
                    verified: Boolean(isVerified)
                };
            }

            let statusSeleksi = student.statusSeleksi;
            if (statusVerif === "Ditolak") {
                statusSeleksi = "Tidak Diterima";
            } else if (statusSeleksi === "Tidak Diterima" && statusVerif === "Terverifikasi") {
                statusSeleksi = "Menunggu";
            }

            await db.execute(
                "UPDATE pendaftar SET statusVerifikasi = ?, catatanVerifikasi = ?, berkas = ?, statusSeleksi = ? WHERE id = ?",
                [statusVerif, catatan, JSON.stringify(berkas), statusSeleksi, id]
            );

            await addLog(`Verifikasi berkas ${student.nama}: Status diubah ke ${statusVerif}`);
            await recalculateSelectionInDb();
            const [updatedRows] = await db.execute("SELECT * FROM pendaftar WHERE id = ?", [id]);
            return sendJSON(res, 200, formatPendaftarRow(updatedRows[0]));
        }

        if (method === "POST" && pathname === "/api/seleksi/run") {
            const result = await recalculateSelectionInDb();
            await addLog("Menjalankan kalkulasi seleksi & perangkingan otomatis.");
            return sendJSON(res, 200, result);
        }

        if (method === "PUT" && pathname === "/api/quotas") {
            const q = await parseJsonBody(req);
            await db.execute(
                "UPDATE quotas SET total = ?, zonasi = ?, prestasi = ?, afirmasi = ?, perpindahan = ? WHERE id = 1",
                [q.total, q.zonasi, q.prestasi, q.afirmasi, q.perpindahan]
            );
            await addLog("Memperbarui konfigurasi kuota daya tampung.");
            return sendJSON(res, 200, await getQuotas());
        }

        if (method === "PUT" && pathname === "/api/settings") {
            const s = await parseJsonBody(req);
            await db.execute("UPDATE settings SET data = ? WHERE id = 1", [JSON.stringify(s)]);
            await addLog("Memperbarui informasi profil sekolah PPDB.");
            return sendJSON(res, 200, await getSettings());
        }

        if (method === "POST" && pathname === "/api/reset") {
            await seedDatabase(true);
            return sendJSON(res, 200, await getBootstrapData());
        }

        if (method === "POST" && pathname === "/api/restore") {
            const data = await parseJsonBody(req);
            const conn = await db.getConnection();
            try {
                await conn.beginTransaction();
                if (Array.isArray(data.pendaftar)) {
                    await conn.execute("DELETE FROM pendaftar");
                    for (const p of data.pendaftar) {
                        await conn.execute(INSERT_PENDAFTAR_SQL, [
                            p.id,
                            p.noDaftar,
                            p.nama,
                            p.nisn,
                            p.nik || "",
                            p.jenisKelamin || "Laki-laki",
                            p.tempatLahir || "Jakarta",
                            p.tanggalLahir || "2008-01-01",
                            p.asalSekolah,
                            p.jalur,
                            Number(p.jarakMeter) || 500,
                            Number(p.nilaiRapor) || 0,
                            Number(p.nilaiPrestasi) || 0,
                            Number(p.skorAkhir) || 0,
                            p.statusVerifikasi || "Menunggu",
                            p.statusSeleksi || "Menunggu",
                            p.rankingJalur !== undefined ? p.rankingJalur : null,
                            p.tanggalDaftar || new Date().toISOString().replace("T", " ").substring(0, 16),
                            p.telepon || "-",
                            p.alamat || "-",
                            p.namaOrtu || "-",
                            p.pekerjaanOrtu || "-",
                            p.catatanVerifikasi || "",
                            JSON.stringify(p.berkas || {})
                        ]);
                    }
                }
                if (data.quotas) {
                    const q = data.quotas;
                    await conn.execute(
                        "UPDATE quotas SET total = ?, zonasi = ?, prestasi = ?, afirmasi = ?, perpindahan = ? WHERE id = 1",
                        [q.total, q.zonasi, q.prestasi, q.afirmasi, q.perpindahan]
                    );
                }
                if (data.settings) {
                    await conn.execute("UPDATE settings SET data = ? WHERE id = 1", [JSON.stringify(data.settings)]);
                }
                await conn.commit();
            } catch (err) {
                await conn.rollback();
                throw err;
            } finally {
                conn.release();
            }
            await addLog("Berhasil memulihkan data sistem dari file backup JSON.");
            return sendJSON(res, 200, await getBootstrapData());
        }

        return sendJSON(res, 404, { error: "Endpoint tidak ditemukan" });
    } catch (err) {
        console.error("Vercel API error:", err);
        return sendJSON(res, 500, { error: err.message || "Terjadi kesalahan server" });
    }
};
