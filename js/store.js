/**
 * Storage & Data Management for Sistem PPDB
 * Mengelola state LocalStorage, CRUD Pendaftar, Seleksi, dan Ekspor
 */

const STORAGE_KEYS = {
    PENDAFTAR: "ppdb_pendaftar_data_v1",
    QUOTAS: "ppdb_quotas_data_v1",
    SETTINGS: "ppdb_settings_data_v1",
    AUTH: "ppdb_auth_session_v1",
    LOGS: "ppdb_activity_logs_v1"
};

class PPDBStore {
    constructor() {
        this._memStorage = {};
        this.useApi = typeof window !== "undefined" && window.location && window.location.protocol.startsWith("http");
        this.init();
    }

    async _apiRequest(url, options = {}) {
        if (!this.useApi) return null;
        try {
            const res = await fetch(url, {
                headers: { "Content-Type": "application/json", ...(options.headers || {}) },
                ...options
            });
            if (!res.ok) {
                const err = await res.json().catch(() => ({}));
                throw new Error(err.error || `HTTP ${res.status}`);
            }
            return await res.json();
        } catch (err) {
            console.warn("API sync warning:", url, err.message);
            return null;
        }
    }

    async syncFromServer() {
        if (!this.useApi) return false;
        const data = await this._apiRequest("/api/bootstrap");
        if (!data) return false;

        if (Array.isArray(data.pendaftar)) {
            this._setItem(STORAGE_KEYS.PENDAFTAR, JSON.stringify(data.pendaftar));
        }
        if (data.quotas) {
            this._setItem(STORAGE_KEYS.QUOTAS, JSON.stringify(data.quotas));
        }
        if (data.settings) {
            this._setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(data.settings));
        }
        if (Array.isArray(data.logs)) {
            this._setItem(STORAGE_KEYS.LOGS, JSON.stringify(data.logs));
        }

        window.dispatchEvent(new CustomEvent("ppdb:data-changed"));
        window.dispatchEvent(new CustomEvent("ppdb:quotas-changed"));
        window.dispatchEvent(new CustomEvent("ppdb:settings-changed"));
        return true;
    }

    _getItem(key) {
        try {
            if (typeof window !== "undefined" && window.localStorage) {
                const val = localStorage.getItem(key);
                if (val !== null) return val;
            }
        } catch (e) {
            console.warn("Storage read fallback:", e);
        }
        return this._memStorage[key] || null;
    }

    _setItem(key, value) {
        this._memStorage[key] = value;
        try {
            if (typeof window !== "undefined" && window.localStorage) {
                localStorage.setItem(key, value);
            }
        } catch (e) {
            console.warn("Storage write fallback:", e);
        }
    }

    init() {
        if (!this._getItem(STORAGE_KEYS.PENDAFTAR)) {
            this.resetToDefault();
        }
    }

    resetToDefault() {
        this._setItem(STORAGE_KEYS.PENDAFTAR, JSON.stringify(FULL_INITIAL_DATA));
        this._setItem(STORAGE_KEYS.QUOTAS, JSON.stringify(INITIAL_QUOTAS));
        this._setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(INITIAL_SETTINGS));
        
        const initialLogs = [
            { id: 1, action: "Inisialisasi Sistem PPDB", time: new Date().toLocaleString("id-ID"), user: "Sistem" },
            { id: 2, action: "Import 35 Data Calon Siswa Terverifikasi Awal", time: new Date().toLocaleString("id-ID"), user: "Panitia PPDB" }
        ];
        this._setItem(STORAGE_KEYS.LOGS, JSON.stringify(initialLogs));
        if (this.useApi) {
            this._apiRequest("/api/reset", { method: "POST" }).then(data => {
                if (data && Array.isArray(data.pendaftar)) {
                    this._setItem(STORAGE_KEYS.PENDAFTAR, JSON.stringify(data.pendaftar));
                    this._setItem(STORAGE_KEYS.QUOTAS, JSON.stringify(data.quotas));
                    this._setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(data.settings));
                    this._setItem(STORAGE_KEYS.LOGS, JSON.stringify(data.logs || []));
                    window.dispatchEvent(new CustomEvent("ppdb:data-changed"));
                    window.dispatchEvent(new CustomEvent("ppdb:quotas-changed"));
                    window.dispatchEvent(new CustomEvent("ppdb:settings-changed"));
                }
            });
        }
        return true;
    }

    // --- Pendaftar Operations ---

    getAllPendaftar() {
        try {
            const raw = this._getItem(STORAGE_KEYS.PENDAFTAR);
            return raw ? JSON.parse(raw) : [];
        } catch (e) {
            console.error("Gagal memuat data pendaftar:", e);
            return [];
        }
    }

    saveAllPendaftar(data) {
        this._setItem(STORAGE_KEYS.PENDAFTAR, JSON.stringify(data));
        window.dispatchEvent(new CustomEvent("ppdb:data-changed"));
    }

    getPendaftarById(id) {
        const all = this.getAllPendaftar();
        return all.find(p => p.id === id || p.noDaftar === id || p.nisn === id) || null;
    }

    addPendaftar(data) {
        const all = this.getAllPendaftar();
        const nextNum = all.length + 1;
        const padNum = String(nextNum).padStart(3, "0");
        const noDaftar = `202601${padNum}`;
        const newId = `PPDB-2026-${padNum}`;

        const rapor = parseFloat(data.nilaiRapor) || 0;
        const prestasi = parseFloat(data.nilaiPrestasi) || 0;
        const skorAkhir = data.jalur === "Prestasi" ? parseFloat((rapor + prestasi).toFixed(2)) : rapor;

        const newStudent = {
            id: newId,
            noDaftar: noDaftar,
            nama: data.nama.trim(),
            nisn: data.nisn.trim(),
            nik: data.nik ? data.nik.trim() : "",
            jenisKelamin: data.jenisKelamin || "Laki-laki",
            tempatLahir: data.tempatLahir || "Jakarta",
            tanggalLahir: data.tanggalLahir || "2008-01-01",
            asalSekolah: data.asalSekolah.trim(),
            jalur: data.jalur || "Zonasi",
            jarakMeter: parseInt(data.jarakMeter) || 500,
            nilaiRapor: rapor,
            nilaiPrestasi: prestasi,
            skorAkhir: skorAkhir,
            statusVerifikasi: "Menunggu",
            statusSeleksi: "Menunggu",
            tanggalDaftar: new Date().toISOString().replace('T', ' ').substring(0, 16),
            telepon: data.telepon || "-",
            alamat: data.alamat || "-",
            namaOrtu: data.namaOrtu || "-",
            pekerjaanOrtu: data.pekerjaanOrtu || "-",
            catatanVerifikasi: "Pendaftar baru belum diverifikasi.",
            berkas: {
                kartuKeluarga: { status: "Menunggu", verified: false },
                aktaKelahiran: { status: "Menunggu", verified: false },
                ijazahSkl: { status: "Menunggu", verified: false },
                kartuIdentitas: { status: "Menunggu", verified: false },
                sertifikatPrestasi: { status: data.jalur === "Prestasi" ? "Menunggu" : "N/A", verified: false }
            }
        };

        all.unshift(newStudent);
        this.saveAllPendaftar(all);
        this.addLog(`Menambahkan calon siswa baru: ${newStudent.nama} (${newStudent.noDaftar})`);
        if (this.useApi) {
            this._apiRequest("/api/pendaftar", {
                method: "POST",
                body: JSON.stringify(data)
            }).then(created => {
                if (created && created.id) {
                    const list = this.getAllPendaftar();
                    const idx = list.findIndex(p => p.id === newStudent.id);
                    if (idx !== -1) {
                        list[idx] = created;
                        this._setItem(STORAGE_KEYS.PENDAFTAR, JSON.stringify(list));
                        window.dispatchEvent(new CustomEvent("ppdb:data-changed"));
                    }
                }
            });
        }
        return newStudent;
    }

    updatePendaftar(id, updatedFields) {
        const all = this.getAllPendaftar();
        const index = all.findIndex(p => p.id === id);
        if (index === -1) return null;

        const current = all[index];
        const rapor = updatedFields.nilaiRapor !== undefined ? parseFloat(updatedFields.nilaiRapor) : current.nilaiRapor;
        const prestasi = updatedFields.nilaiPrestasi !== undefined ? parseFloat(updatedFields.nilaiPrestasi) : current.nilaiPrestasi;
        const jalur = updatedFields.jalur || current.jalur;
        const skorAkhir = jalur === "Prestasi" ? parseFloat((rapor + prestasi).toFixed(2)) : rapor;

        all[index] = {
            ...current,
            ...updatedFields,
            nilaiRapor: rapor,
            nilaiPrestasi: prestasi,
            skorAkhir: skorAkhir
        };

        this.saveAllPendaftar(all);
        this.addLog(`Mengubah data calon siswa: ${current.nama} (${current.noDaftar})`);
        if (this.useApi) {
            this._apiRequest(`/api/pendaftar/${encodeURIComponent(id)}`, {
                method: "PUT",
                body: JSON.stringify(updatedFields)
            });
        }
        return all[index];
    }

    deletePendaftar(id) {
        const all = this.getAllPendaftar();
        const target = all.find(p => p.id === id);
        if (!target) return false;

        const filtered = all.filter(p => p.id !== id);
        this.saveAllPendaftar(filtered);
        this.addLog(`Menghapus data calon siswa: ${target.nama} (${target.noDaftar})`);
        if (this.useApi) {
            this._apiRequest(`/api/pendaftar/${encodeURIComponent(id)}`, {
                method: "DELETE"
            });
        }
        return true;
    }

    // --- Verifikasi Berkas ---

    verifyPendaftar(id, statusVerif, catatan, berkasChecklist = {}) {
        const all = this.getAllPendaftar();
        const index = all.findIndex(p => p.id === id);
        if (index === -1) return null;

        const student = all[index];
        student.statusVerifikasi = statusVerif;
        student.catatanVerifikasi = catatan || (statusVerif === "Terverifikasi" ? "Semua berkas persyaratan valid." : "Berkas tidak memenuhi kriteria persyaratan.");

        // Update berkas checklist
        student.berkas = student.berkas || {};
        for (const [key, isVerified] of Object.entries(berkasChecklist)) {
            student.berkas[key] = {
                status: isVerified ? "Valid" : (statusVerif === "Ditolak" ? "Ditolak" : "Menunggu"),
                verified: Boolean(isVerified)
            };
        }

        if (statusVerif === "Ditolak") {
            student.statusSeleksi = "Tidak Diterima";
        } else if (student.statusSeleksi === "Tidak Diterima" && statusVerif === "Terverifikasi") {
            student.statusSeleksi = "Menunggu";
        }

        all[index] = student;
        this.saveAllPendaftar(all);
        this.addLog(`Verifikasi berkas ${student.nama}: Status diubah ke ${statusVerif}`);
        if (this.useApi) {
            this._apiRequest(`/api/pendaftar/${encodeURIComponent(id)}/verify`, {
                method: "POST",
                body: JSON.stringify({
                    statusVerifikasi: statusVerif,
                    catatan,
                    berkasChecklist
                })
            }).then(() => this.syncFromServer());
        } else {
            this.runSelectionCalculation();
        }
        return student;
    }

    // --- Otomasi Seleksi & Ranking ---

    runSelectionCalculation() {
        const all = this.getAllPendaftar();
        const quotas = this.getQuotas();

        // Pisahkan per jalur
        const jalurGroups = {
            "Zonasi": [],
            "Prestasi": [],
            "Afirmasi": [],
            "Perpindahan": []
        };

        all.forEach(p => {
            if (jalurGroups[p.jalur]) {
                jalurGroups[p.jalur].push(p);
            }
        });

        // Urutkan per jalur:
        // 1. Zonasi: Diutamakan Terverifikasi, lalu jarak terdekat, lalu skor akhir jika jarak sama
        jalurGroups["Zonasi"].sort((a, b) => {
            if (a.statusVerifikasi !== b.statusVerifikasi) {
                if (a.statusVerifikasi === "Terverifikasi") return -1;
                if (b.statusVerifikasi === "Terverifikasi") return 1;
            }
            if (a.jarakMeter !== b.jarakMeter) {
                return a.jarakMeter - b.jarakMeter;
            }
            return b.skorAkhir - a.skorAkhir;
        });

        // 2. Prestasi: Diutamakan Terverifikasi, lalu skor akhir tertinggi
        jalurGroups["Prestasi"].sort((a, b) => {
            if (a.statusVerifikasi !== b.statusVerifikasi) {
                if (a.statusVerifikasi === "Terverifikasi") return -1;
                if (b.statusVerifikasi === "Terverifikasi") return 1;
            }
            return b.skorAkhir - a.skorAkhir;
        });

        // 3. Afirmasi: Diutamakan Terverifikasi, lalu skor akhir
        jalurGroups["Afirmasi"].sort((a, b) => {
            if (a.statusVerifikasi !== b.statusVerifikasi) {
                if (a.statusVerifikasi === "Terverifikasi") return -1;
                if (b.statusVerifikasi === "Terverifikasi") return 1;
            }
            return b.skorAkhir - a.skorAkhir;
        });

        // 4. Perpindahan: Diutamakan Terverifikasi, lalu skor akhir
        jalurGroups["Perpindahan"].sort((a, b) => {
            if (a.statusVerifikasi !== b.statusVerifikasi) {
                if (a.statusVerifikasi === "Terverifikasi") return -1;
                if (b.statusVerifikasi === "Terverifikasi") return 1;
            }
            return b.skorAkhir - a.skorAkhir;
        });

        const kuotaMap = {
            "Zonasi": quotas.zonasi,
            "Prestasi": quotas.prestasi,
            "Afirmasi": quotas.afirmasi,
            "Perpindahan": quotas.perpindahan
        };

        // Update status seleksi
        for (const [jalur, list] of Object.entries(jalurGroups)) {
            const limit = kuotaMap[jalur] || 20;
            const cadanganLimit = limit + Math.ceil(limit * 0.3); // 30% cadangan

            list.forEach((p, index) => {
                const rank = index + 1;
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
            });
        }

        this.saveAllPendaftar(all);
        this.addLog("Menjalankan kalkulasi seleksi & perangkingan otomatis.");
        if (this.useApi) {
            this._apiRequest("/api/seleksi/run", { method: "POST" });
        }
        return all;
    }

    // --- Statistics & Charts ---

    getStats() {
        const all = this.getAllPendaftar();
        const total = all.length;
        const terverifikasi = all.filter(p => p.statusVerifikasi === "Terverifikasi").length;
        const menunggu = all.filter(p => p.statusVerifikasi === "Menunggu").length;
        const ditolak = all.filter(p => p.statusVerifikasi === "Ditolak").length;
        const diterima = all.filter(p => p.statusSeleksi === "Diterima").length;
        const cadangan = all.filter(p => p.statusSeleksi === "Cadangan").length;

        return { total, terverifikasi, menunggu, ditolak, diterima, cadangan };
    }

    getDailyTrends() {
        const all = this.getAllPendaftar();
        const map = {};

        all.forEach(p => {
            const date = (p.tanggalDaftar || "2026-06-01").substring(0, 10);
            map[date] = (map[date] || 0) + 1;
        });

        // Urutkan tanggal
        const dates = Object.keys(map).sort();
        const counts = dates.map(d => map[d]);

        // Format tanggal Indonesia ramah (dd/MM)
        const labels = dates.map(d => {
            const parts = d.split("-");
            return `${parts[2]}/${parts[1]}`;
        });

        return { labels, counts };
    }

    getJalurDistribution() {
        const all = this.getAllPendaftar();
        const counts = {
            "Zonasi": 0,
            "Prestasi": 0,
            "Afirmasi": 0,
            "Perpindahan": 0
        };

        all.forEach(p => {
            if (counts[p.jalur] !== undefined) {
                counts[p.jalur]++;
            } else {
                counts[p.jalur] = 1;
            }
        });

        return {
            labels: Object.keys(counts),
            data: Object.values(counts)
        };
    }

    // --- Quotas & Settings ---

    getQuotas() {
        try {
            const raw = this._getItem(STORAGE_KEYS.QUOTAS);
            return raw ? JSON.parse(raw) : INITIAL_QUOTAS;
        } catch (e) {
            return INITIAL_QUOTAS;
        }
    }

    saveQuotas(quotas) {
        this._setItem(STORAGE_KEYS.QUOTAS, JSON.stringify(quotas));
        this.addLog("Memperbarui konfigurasi kuota daya tampung.");
        window.dispatchEvent(new CustomEvent("ppdb:quotas-changed"));
        if (this.useApi) {
            this._apiRequest("/api/quotas", {
                method: "PUT",
                body: JSON.stringify(quotas)
            });
        }
    }

    getSettings() {
        try {
            const raw = this._getItem(STORAGE_KEYS.SETTINGS);
            return raw ? JSON.parse(raw) : INITIAL_SETTINGS;
        } catch (e) {
            return INITIAL_SETTINGS;
        }
    }

    saveSettings(settings) {
        this._setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
        this.addLog("Memperbarui informasi profil sekolah PPDB.");
        window.dispatchEvent(new CustomEvent("ppdb:settings-changed"));
        if (this.useApi) {
            this._apiRequest("/api/settings", {
                method: "PUT",
                body: JSON.stringify(settings)
            });
        }
    }

    // --- Logs ---

    getLogs() {
        try {
            const raw = this._getItem(STORAGE_KEYS.LOGS);
            return raw ? JSON.parse(raw) : [];
        } catch (e) {
            return [];
        }
    }

    addLog(action) {
        const logs = this.getLogs();
        logs.unshift({
            id: Date.now(),
            action: action,
            time: new Date().toLocaleString("id-ID"),
            user: "Admin Panitia"
        });
        if (logs.length > 50) logs.pop();
        this._setItem(STORAGE_KEYS.LOGS, JSON.stringify(logs));
    }

    // --- Import / Export ---

    exportCSV() {
        const all = this.getAllPendaftar();
        if (!all.length) return "";

        const headers = ["No Daftar", "Nama Lengkap", "NISN", "NIK", "JK", "Asal Sekolah", "Jalur", "Jarak (m)", "Nilai Rapor", "Nilai Prestasi", "Skor Akhir", "Status Verifikasi", "Status Seleksi", "Tanggal Daftar"];
        const rows = all.map((p, i) => [
            p.noDaftar,
            `"${p.nama}"`,
            `'${p.nisn}`,
            `'${p.nik || ""}`,
            p.jenisKelamin,
            `"${p.asalSekolah}"`,
            p.jalur,
            p.jarakMeter,
            p.nilaiRapor,
            p.nilaiPrestasi,
            p.skorAkhir,
            p.statusVerifikasi,
            p.statusSeleksi,
            p.tanggalDaftar
        ]);

        const csvContent = [headers.join(","), ...rows.map(r => r.join(","))].join("\r\n");
        const blob = new Blob(["\uFEFF" + csvContent], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.setAttribute("href", url);
        link.setAttribute("download", `Data_Pendaftar_PPDB_${new Date().toISOString().substring(0, 10)}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        this.addLog("Mengekspor seluruh data pendaftar ke format CSV.");
    }

    backupJSON() {
        const backupData = {
            pendaftar: this.getAllPendaftar(),
            quotas: this.getQuotas(),
            settings: this.getSettings(),
            timestamp: new Date().toISOString()
        };
        const blob = new Blob([JSON.stringify(backupData, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.setAttribute("href", url);
        link.setAttribute("download", `PPDB_Backup_${new Date().toISOString().substring(0, 10)}.json`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        this.addLog("Mengunduh file backup sistem PPDB (.json).");
    }

    restoreJSON(jsonString) {
        try {
            const data = JSON.parse(jsonString);
            if (data.pendaftar && Array.isArray(data.pendaftar)) {
                this._setItem(STORAGE_KEYS.PENDAFTAR, JSON.stringify(data.pendaftar));
            }
            if (data.quotas) {
                this._setItem(STORAGE_KEYS.QUOTAS, JSON.stringify(data.quotas));
            }
            if (data.settings) {
                this._setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(data.settings));
            }
            this.addLog("Berhasil memulihkan data sistem dari file backup JSON.");
            window.dispatchEvent(new CustomEvent("ppdb:data-changed"));
            if (this.useApi) {
                this._apiRequest("/api/restore", {
                    method: "POST",
                    body: JSON.stringify(data)
                });
            }
            return true;
        } catch (e) {
            console.error("Gagal restore:", e);
            return false;
        }
    }
}

// Singleton global instance
window.ppdbStore = new PPDBStore();
