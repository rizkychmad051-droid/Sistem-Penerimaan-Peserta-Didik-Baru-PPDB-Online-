/**
 * Unified Backend Server + SQLite Database + Static Frontend Server
 * Sistem Informasi PPDB Online
 */

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { exec } = require("node:child_process");
const { DatabaseSync } = require("node:sqlite");

const PORT = parseInt(process.env.PORT, 10) || 8080;
const ROOT_DIR = __dirname;
const DB_DIR = path.join(ROOT_DIR, "db");
const DB_PATH = path.join(DB_DIR, "ppdb.sqlite");

const MIME_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".svg": "image/svg+xml",
    ".ico": "image/x-icon",
    ".woff2": "font/woff2",
    ".woff": "font/woff"
};

// --- Load Initial Mock Data for Seeding ---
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

// --- Initialize SQLite Database ---
if (!fs.existsSync(DB_DIR)) {
    fs.mkdirSync(DB_DIR, { recursive: true });
}

const db = new DatabaseSync(DB_PATH);
db.exec("PRAGMA journal_mode = WAL;");
db.exec("PRAGMA foreign_keys = ON;");

db.exec(`
CREATE TABLE IF NOT EXISTS pendaftar (
    id TEXT PRIMARY KEY,
    noDaftar TEXT UNIQUE NOT NULL,
    nama TEXT NOT NULL,
    nisn TEXT NOT NULL,
    nik TEXT DEFAULT '',
    jenisKelamin TEXT DEFAULT 'Laki-laki',
    tempatLahir TEXT DEFAULT 'Jakarta',
    tanggalLahir TEXT DEFAULT '2008-01-01',
    asalSekolah TEXT NOT NULL,
    jalur TEXT NOT NULL,
    jarakMeter INTEGER DEFAULT 500,
    nilaiRapor REAL DEFAULT 0,
    nilaiPrestasi REAL DEFAULT 0,
    skorAkhir REAL DEFAULT 0,
    statusVerifikasi TEXT DEFAULT 'Menunggu',
    statusSeleksi TEXT DEFAULT 'Menunggu',
    rankingJalur INTEGER DEFAULT NULL,
    tanggalDaftar TEXT NOT NULL,
    telepon TEXT DEFAULT '-',
    alamat TEXT DEFAULT '-',
    namaOrtu TEXT DEFAULT '-',
    pekerjaanOrtu TEXT DEFAULT '-',
    catatanVerifikasi TEXT DEFAULT '',
    berkas TEXT DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS quotas (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    total INTEGER NOT NULL,
    zonasi INTEGER NOT NULL,
    prestasi INTEGER NOT NULL,
    afirmasi INTEGER NOT NULL,
    perpindahan INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    data TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    action TEXT NOT NULL,
    time TEXT NOT NULL,
    user TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    nama TEXT NOT NULL,
    role TEXT NOT NULL,
    avatar TEXT DEFAULT ''
);
`);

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
        rankingJalur: row.rankingJalur !== null ? Number(row.rankingJalur) : undefined,
        berkas
    };
}

const insertPendaftarStmt = db.prepare(`
    INSERT INTO pendaftar (
        id, noDaftar, nama, nisn, nik, jenisKelamin, tempatLahir, tanggalLahir,
        asalSekolah, jalur, jarakMeter, nilaiRapor, nilaiPrestasi, skorAkhir,
        statusVerifikasi, statusSeleksi, rankingJalur, tanggalDaftar,
        telepon, alamat, namaOrtu, pekerjaanOrtu, catatanVerifikasi, berkas
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);

function seedDatabase(forceReset = false) {
    const countRow = db.prepare("SELECT COUNT(*) AS cnt FROM pendaftar").get();
    const userCountRow = db.prepare("SELECT COUNT(*) AS cnt FROM users").get();

    if (userCountRow.cnt === 0) {
        db.prepare(`
            INSERT INTO users (email, password, nama, role, avatar)
            VALUES (?, ?, ?, ?, ?)
        `).run(
            "rizky123@gmail.com",
            "admin123",
            "Rizky Achmad",
            "Ketua Panitia PPDB",
            ""
        );
    } else {
        db.prepare("UPDATE users SET email = 'rizky123@gmail.com', nama = 'Rizky Achmad', avatar = '' WHERE LOWER(email) IN ('admin@ppdb.sch.id', 'rizky123@gmail.com')").run();
    }

    if (!forceReset && countRow.cnt > 0) {
        return;
    }

    const seed = loadSeedData();

    db.exec("BEGIN TRANSACTION;");
    try {
        db.exec("DELETE FROM pendaftar;");
        db.exec("DELETE FROM quotas;");
        db.exec("DELETE FROM settings;");
        db.exec("DELETE FROM logs;");

        for (const p of seed.FULL_INITIAL_DATA) {
            insertPendaftarStmt.run(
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
            );
        }

        const q = seed.INITIAL_QUOTAS;
        db.prepare(`
            INSERT INTO quotas (id, total, zonasi, prestasi, afirmasi, perpindahan)
            VALUES (1, ?, ?, ?, ?, ?)
        `).run(q.total, q.zonasi, q.prestasi, q.afirmasi, q.perpindahan);

        db.prepare("INSERT INTO settings (id, data) VALUES (1, ?)").run(
            JSON.stringify(seed.INITIAL_SETTINGS)
        );

        const nowStr = new Date().toLocaleString("id-ID");
        db.prepare("INSERT INTO logs (action, time, user) VALUES (?, ?, ?)").run(
            "Inisialisasi Database SQLite PPDB",
            nowStr,
            "Sistem"
        );
        db.prepare("INSERT INTO logs (action, time, user) VALUES (?, ?, ?)").run(
            `Import ${seed.FULL_INITIAL_DATA.length} Data Calon Siswa Awal`,
            nowStr,
            "Panitia PPDB"
        );

        db.exec("COMMIT;");
    } catch (err) {
        db.exec("ROLLBACK;");
        throw err;
    }
}

seedDatabase(false);

// --- Database Helpers ---
function addLog(action, user = "Admin Panitia") {
    const time = new Date().toLocaleString("id-ID");
    db.prepare("INSERT INTO logs (action, time, user) VALUES (?, ?, ?)").run(action, time, user);
    // Keep last 50 logs
    db.exec(`
        DELETE FROM logs WHERE id NOT IN (
            SELECT id FROM logs ORDER BY id DESC LIMIT 50
        );
    `);
}

function getAllPendaftar() {
    const rows = db.prepare("SELECT * FROM pendaftar ORDER BY rowid DESC").all();
    return rows.map(formatPendaftarRow);
}

function getQuotas() {
    const row = db.prepare("SELECT total, zonasi, prestasi, afirmasi, perpindahan FROM quotas WHERE id = 1").get();
    return row || { total: 300, zonasi: 150, prestasi: 90, afirmasi: 45, perpindahan: 15 };
}

function getSettings() {
    const row = db.prepare("SELECT data FROM settings WHERE id = 1").get();
    return row ? JSON.parse(row.data) : {};
}

function getLogs() {
    return db.prepare("SELECT id, action, time, user FROM logs ORDER BY id DESC LIMIT 50").all();
}

function recalculateSelectionInDb() {
    const all = getAllPendaftar();
    const quotas = getQuotas();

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

    const updateStmt = db.prepare("UPDATE pendaftar SET rankingJalur = ?, statusSeleksi = ? WHERE id = ?");
    db.exec("BEGIN TRANSACTION;");
    try {
        for (const [jalur, list] of Object.entries(jalurGroups)) {
            const limit = kuotaMap[jalur] || 20;
            const cadanganLimit = limit + Math.ceil(limit * 0.3);
            list.forEach((p, idx) => {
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
                updateStmt.run(p.rankingJalur, p.statusSeleksi, p.id);
            });
        }
        db.exec("COMMIT;");
    } catch (err) {
        db.exec("ROLLBACK;");
        throw err;
    }
    return getAllPendaftar();
}

function getBootstrapData() {
    return {
        pendaftar: getAllPendaftar(),
        quotas: getQuotas(),
        settings: getSettings(),
        logs: getLogs()
    };
}

// --- Validator Peserta Pendaftar ---
const ALLOWED_JALUR = ["Zonasi", "Prestasi", "Afirmasi", "Perpindahan"];
const ALLOWED_JK = ["Laki-laki", "Perempuan"];

function validatePendaftarData(data, { isUpdate = false, existingId = null } = {}) {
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
            const dupNisn = existingId
                ? db.prepare("SELECT noDaftar FROM pendaftar WHERE nisn = ? AND id != ?").get(nisn, existingId)
                : db.prepare("SELECT noDaftar FROM pendaftar WHERE nisn = ?").get(nisn);
            if (dupNisn) {
                errors.nisn = `NISN ${nisn} sudah terdaftar (No. Daftar: ${dupNisn.noDaftar}).`;
            }
        }
    }

    const nik = (data.nik || "").trim();
    if (nik !== "") {
        if (!/^\d{16}$/.test(nik)) {
            errors.nik = "NIK harus terdiri dari tepat 16 digit angka.";
        } else {
            const dupNik = existingId
                ? db.prepare("SELECT noDaftar FROM pendaftar WHERE nik = ? AND id != ?").get(nik, existingId)
                : db.prepare("SELECT noDaftar FROM pendaftar WHERE nik = ?").get(nik);
            if (dupNik) {
                errors.nik = `NIK ${nik} sudah terdaftar pada pendaftar lain (No. Daftar: ${dupNik.noDaftar}).`;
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

// --- HTTP Helpers ---
function sendJSON(res, statusCode, payload) {
    const body = JSON.stringify(payload);
    res.writeHead(statusCode, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store"
    });
    res.end(body);
}

function readRequestBody(req) {
    return new Promise((resolve, reject) => {
        let raw = "";
        req.on("data", chunk => {
            raw += chunk;
            if (raw.length > 5 * 1024 * 1024) {
                reject(new Error("Payload too large"));
                req.destroy();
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

// --- API Router ---
async function handleApi(req, res, pathname) {
    const method = req.method.toUpperCase();

    if (method === "GET" && pathname === "/api/health") {
        return sendJSON(res, 200, { ok: true, database: "sqlite", path: "db/ppdb.sqlite" });
    }

    if (method === "GET" && pathname === "/api/bootstrap") {
        return sendJSON(res, 200, getBootstrapData());
    }

    if (method === "POST" && pathname === "/api/auth/login") {
        const body = await readRequestBody(req);
        const cleanEmail = (body.email || "").trim().toLowerCase();
        const password = body.password || "";
        const user = db.prepare(
            "SELECT email, nama, role, avatar FROM users WHERE (LOWER(email) = ? OR (? = 'admin' AND LOWER(email) = 'rizky123@gmail.com')) AND password = ?"
        ).get(cleanEmail, cleanEmail, password);

        if (!user) {
            return sendJSON(res, 401, {
                error: "Email atau password yang Anda masukkan salah. Gunakan rizky123@gmail.com / admin123"
            });
        }
        return sendJSON(res, 200, {
            ...user,
            loginAt: new Date().toISOString()
        });
    }

    if (method === "POST" && pathname === "/api/siswa/login") {
        const body = await readRequestBody(req);
        const identifier = (body.identifier || "").trim();
        if (!identifier) {
            return sendJSON(res, 400, { error: "Masukkan NISN atau Nomor Pendaftaran." });
        }
        const row = db.prepare(
            "SELECT * FROM pendaftar WHERE nisn = ? OR noDaftar = ? LIMIT 1"
        ).get(identifier, identifier);
        if (!row) {
            return sendJSON(res, 404, {
                error: "Data calon siswa tidak ditemukan. Periksa kembali NISN / Nomor Pendaftaran Anda atau daftar baru."
            });
        }
        return sendJSON(res, 200, formatPendaftarRow(row));
    }

    if (method === "GET" && pathname === "/api/pendaftar") {
        return sendJSON(res, 200, getAllPendaftar());
    }

    if (method === "POST" && pathname === "/api/pendaftar/validate") {
        const data = await readRequestBody(req);
        const result = validatePendaftarData(data, { isUpdate: Boolean(data.isUpdate), existingId: data.existingId || null });
        return sendJSON(res, result.valid ? 200 : 400, result);
    }

    if (method === "POST" && pathname === "/api/pendaftar") {
        const settings = getSettings();
        if (settings && settings.statusPendaftaran === "Tutup") {
            return sendJSON(res, 403, { error: "Pendaftaran PPDB saat ini sedang ditutup oleh panitia." });
        }

        const data = await readRequestBody(req);
        const validation = validatePendaftarData(data, { isUpdate: false });
        if (!validation.valid) {
            const isDup = validation.errors.nisn && validation.errors.nisn.includes("sudah terdaftar");
            return sendJSON(res, isDup ? 409 : 400, {
                error: validation.message,
                fieldErrors: validation.errors
            });
        }
        const countRow = db.prepare("SELECT COUNT(*) AS cnt FROM pendaftar").get();
        let nextNum = countRow.cnt + 1;
        let padNum = String(nextNum).padStart(3, "0");
        let newId = `PPDB-2026-${padNum}`;
        let noDaftar = `202601${padNum}`;

        while (db.prepare("SELECT 1 FROM pendaftar WHERE id = ? OR noDaftar = ?").get(newId, noDaftar)) {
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

        insertPendaftarStmt.run(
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
        );

        addLog(`Menambahkan calon siswa baru: ${(data.nama || "").trim()} (${noDaftar})`);
        const created = formatPendaftarRow(db.prepare("SELECT * FROM pendaftar WHERE id = ?").get(newId));
        return sendJSON(res, 201, created);
    }

    const pendaftarMatch = pathname.match(/^\/api\/pendaftar\/([^/]+)$/);
    if (pendaftarMatch) {
        const id = decodeURIComponent(pendaftarMatch[1]);
        const existing = db.prepare("SELECT * FROM pendaftar WHERE id = ?").get(id);
        if (!existing) return sendJSON(res, 404, { error: "Pendaftar tidak ditemukan" });

        if (method === "PUT") {
            const fields = await readRequestBody(req);
            const validation = validatePendaftarData(fields, { isUpdate: true, existingId: id });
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

            const merged = {
                ...current,
                ...fields,
                nilaiRapor: rapor,
                nilaiPrestasi: prestasi,
                skorAkhir
            };

            db.prepare(`
                UPDATE pendaftar SET
                    nama = ?, nisn = ?, nik = ?, jenisKelamin = ?, tempatLahir = ?, tanggalLahir = ?,
                    asalSekolah = ?, jalur = ?, jarakMeter = ?, nilaiRapor = ?, nilaiPrestasi = ?, skorAkhir = ?,
                    statusVerifikasi = ?, statusSeleksi = ?, telepon = ?, alamat = ?, namaOrtu = ?, pekerjaanOrtu = ?,
                    catatanVerifikasi = ?, berkas = ?
                WHERE id = ?
            `).run(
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
            );

            addLog(`Mengubah data calon siswa: ${current.nama} (${current.noDaftar})`);
            const updated = formatPendaftarRow(db.prepare("SELECT * FROM pendaftar WHERE id = ?").get(id));
            return sendJSON(res, 200, updated);
        }

        if (method === "DELETE") {
            db.prepare("DELETE FROM pendaftar WHERE id = ?").run(id);
            addLog(`Menghapus data calon siswa: ${existing.nama} (${existing.noDaftar})`);
            return sendJSON(res, 200, { deleted: true });
        }
    }

    const auditMatch = pathname.match(/^\/api\/pendaftar\/([^/]+)\/audit$/);
    if (method === "GET" && auditMatch) {
        const id = decodeURIComponent(auditMatch[1]);
        const existing = db.prepare("SELECT * FROM pendaftar WHERE id = ?").get(id);
        if (!existing) return sendJSON(res, 404, { error: "Pendaftar tidak ditemukan" });
        return sendJSON(res, 200, auditPendaftarEligibility(formatPendaftarRow(existing)));
    }

    const verifyMatch = pathname.match(/^\/api\/pendaftar\/([^/]+)\/verify$/);
    if (method === "POST" && verifyMatch) {
        const id = decodeURIComponent(verifyMatch[1]);
        const existing = db.prepare("SELECT * FROM pendaftar WHERE id = ?").get(id);
        if (!existing) return sendJSON(res, 404, { error: "Pendaftar tidak ditemukan" });

        const body = await readRequestBody(req);
        const student = formatPendaftarRow(existing);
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

        db.prepare(`
            UPDATE pendaftar
            SET statusVerifikasi = ?, catatanVerifikasi = ?, berkas = ?, statusSeleksi = ?
            WHERE id = ?
        `).run(statusVerif, catatan, JSON.stringify(berkas), statusSeleksi, id);

        addLog(`Verifikasi berkas ${student.nama}: Status diubah ke ${statusVerif}`);
        // Otomatis hitung ulang seleksi & peringkat jalur saat verifikasi berubah
        recalculateSelectionInDb();
        const updated = formatPendaftarRow(db.prepare("SELECT * FROM pendaftar WHERE id = ?").get(id));
        return sendJSON(res, 200, updated);
    }

    if (method === "POST" && pathname === "/api/seleksi/run") {
        const result = recalculateSelectionInDb();
        addLog("Menjalankan kalkulasi seleksi & perangkingan otomatis.");
        return sendJSON(res, 200, result);
    }

    if (method === "PUT" && pathname === "/api/quotas") {
        const q = await readRequestBody(req);
        db.prepare(`
            UPDATE quotas SET total = ?, zonasi = ?, prestasi = ?, afirmasi = ?, perpindahan = ? WHERE id = 1
        `).run(q.total, q.zonasi, q.prestasi, q.afirmasi, q.perpindahan);
        addLog("Memperbarui konfigurasi kuota daya tampung.");
        return sendJSON(res, 200, getQuotas());
    }

    if (method === "PUT" && pathname === "/api/settings") {
        const s = await readRequestBody(req);
        db.prepare("UPDATE settings SET data = ? WHERE id = 1").run(JSON.stringify(s));
        addLog("Memperbarui informasi profil sekolah PPDB.");
        return sendJSON(res, 200, getSettings());
    }

    if (method === "POST" && pathname === "/api/reset") {
        seedDatabase(true);
        return sendJSON(res, 200, getBootstrapData());
    }

    if (method === "POST" && pathname === "/api/restore") {
        const data = await readRequestBody(req);
        db.exec("BEGIN TRANSACTION;");
        try {
            if (Array.isArray(data.pendaftar)) {
                db.exec("DELETE FROM pendaftar;");
                for (const p of data.pendaftar) {
                    insertPendaftarStmt.run(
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
                    );
                }
            }
            if (data.quotas) {
                const q = data.quotas;
                db.prepare("UPDATE quotas SET total = ?, zonasi = ?, prestasi = ?, afirmasi = ?, perpindahan = ? WHERE id = 1")
                    .run(q.total, q.zonasi, q.prestasi, q.afirmasi, q.perpindahan);
            }
            if (data.settings) {
                db.prepare("UPDATE settings SET data = ? WHERE id = 1").run(JSON.stringify(data.settings));
            }
            db.exec("COMMIT;");
        } catch (err) {
            db.exec("ROLLBACK;");
            throw err;
        }
        addLog("Berhasil memulihkan data sistem dari file backup JSON.");
        return sendJSON(res, 200, getBootstrapData());
    }

    return sendJSON(res, 404, { error: "Endpoint tidak ditemukan" });
}

// --- Static File Server ---
function serveStatic(req, res, pathname) {
    let relPath = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
    const safePath = path.normalize(relPath).replace(/^(\.\.(\/|\\|$))+/, "");
    const filePath = path.join(ROOT_DIR, safePath);

    if (!filePath.startsWith(ROOT_DIR)) {
        res.writeHead(403);
        return res.end("Forbidden");
    }

    // Never expose database file directly over HTTP
    if (safePath.startsWith("db" + path.sep) || safePath.endsWith(".sqlite")) {
        res.writeHead(403);
        return res.end("Forbidden");
    }

    fs.readFile(filePath, (err, content) => {
        if (err) {
            res.writeHead(err.code === "ENOENT" ? 404 : 500, { "Content-Type": "text/plain; charset=utf-8" });
            return res.end(err.code === "ENOENT" ? "404 Not Found" : "500 Internal Server Error");
        }
        const ext = path.extname(filePath).toLowerCase();
        res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
        res.end(content);
    });
}

// --- Start Server ---
const server = http.createServer(async (req, res) => {
    try {
        const urlObj = new URL(req.url, `http://${req.headers.host || "localhost"}`);
        if (urlObj.pathname.startsWith("/api/")) {
            await handleApi(req, res, urlObj.pathname);
        } else {
            serveStatic(req, res, urlObj.pathname);
        }
    } catch (err) {
        console.error("Server error:", err);
        if (!res.headersSent) {
            sendJSON(res, 500, { error: err.message || "Terjadi kesalahan server" });
        }
    }
});

function openBrowser(url) {
    if (process.platform === "win32") {
        exec(`start "" "${url}"`);
    } else if (process.platform === "darwin") {
        exec(`open "${url}"`);
    } else {
        exec(`xdg-open "${url}"`);
    }
}

server.on("error", (err) => {
    if (err.code === "EADDRINUSE") {
        const url = `http://localhost:${PORT}`;
        console.log(`Server PPDB sudah berjalan di ${url}`);
        if (process.argv.includes("--open")) {
            openBrowser(url);
        }
        process.exit(0);
    }
    console.error("Gagal menjalankan server:", err);
    process.exit(1);
});

server.listen(PORT, () => {
    const url = `http://localhost:${PORT}`;
    console.log("========================================================");
    console.log("  Sistem Informasi PPDB Online + Database SQLite");
    console.log(`  Server aktif : ${url}`);
    console.log(`  Database     : ${DB_PATH}`);
    console.log("  Tekan Ctrl+C untuk menghentikan server.");
    console.log("========================================================");
    if (process.argv.includes("--open")) {
        openBrowser(url);
    }
});
