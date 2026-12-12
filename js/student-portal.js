/**
 * Student Portal Module (Aktor Calon Siswa)
 * Menangani pendaftaran siswa baru, login/cek status dengan NISN/No. Daftar,
 * dan tampilan Kartu Peserta + Status Verifikasi & Seleksi.
 */

(function () {
    const STUDENT_SESSION_KEY = "ppdb_student_session_v1";

    function getStudentSession() {
        try {
            const raw = sessionStorage.getItem(STUDENT_SESSION_KEY) || localStorage.getItem(STUDENT_SESSION_KEY);
            return raw ? JSON.parse(raw) : null;
        } catch {
            return null;
        }
    }

    function saveStudentSession(student) {
        try {
            if (student) {
                sessionStorage.setItem(STUDENT_SESSION_KEY, JSON.stringify(student));
            } else {
                sessionStorage.removeItem(STUDENT_SESSION_KEY);
                localStorage.removeItem(STUDENT_SESSION_KEY);
            }
        } catch {}
    }

    function getStatusBadgeHtml(status, type) {
        if (type === "verif") {
            if (status === "Terverifikasi") return `<span class="badge badge-success">✓ Terverifikasi</span>`;
            if (status === "Ditolak") return `<span class="badge badge-danger">✕ Ditolak</span>`;
            return `<span class="badge badge-warning">⏳ Menunggu Verifikasi</span>`;
        }
        if (status === "Diterima") return `<span class="badge badge-success">🎉 DITERIMA</span>`;
        if (status === "Cadangan") return `<span class="badge badge-info">📋 CADANGAN</span>`;
        if (status === "Tidak Diterima") return `<span class="badge badge-danger">✕ Tidak Diterima</span>`;
        return `<span class="badge badge-warning">⏳ Menunggu Pengumuman</span>`;
    }

    function renderStudentDashboard(student) {
        const gate = document.getElementById("studentGate");
        const dash = document.getElementById("studentDashboard");
        if (!gate || !dash || !student) return;

        gate.style.display = "none";
        dash.style.display = "block";

        document.getElementById("stuDashNama").textContent = student.nama || "-";
        document.getElementById("stuDashNoDaftar").textContent = student.noDaftar || "-";
        document.getElementById("stuDashNisn").textContent = student.nisn || "-";
        document.getElementById("stuDashVerifBadge").innerHTML = getStatusBadgeHtml(student.statusVerifikasi, "verif");
        document.getElementById("stuDashCatatan").textContent = student.catatanVerifikasi || "Menunggu pemeriksaan berkas oleh panitia.";
        document.getElementById("stuDashSeleksiBadge").innerHTML = getStatusBadgeHtml(student.statusSeleksi, "seleksi");
        document.getElementById("stuDashRanking").textContent = student.rankingJalur
            ? `Peringkat #${student.rankingJalur} pada jalur ${student.jalur}`
            : "Perangkingan belum dijalankan / menunggu verifikasi.";
        document.getElementById("stuDashJalur").textContent = student.jalur || "-";
        document.getElementById("stuDashSkor").textContent =
            `Skor Akhir: ${student.skorAkhir ?? "-"} • Rapor: ${student.nilaiRapor ?? "-"} • Jarak: ${student.jarakMeter ?? "-"} m`;

        document.getElementById("stuDashBiodata").innerHTML = `
            <div><strong>Asal Sekolah:</strong> ${student.asalSekolah || "-"}</div>
            <div><strong>Jenis Kelamin:</strong> ${student.jenisKelamin || "-"}</div>
            <div><strong>TTL:</strong> ${student.tempatLahir || "-"}, ${student.tanggalLahir || "-"}</div>
            <div><strong>Telepon:</strong> ${student.telepon || "-"}</div>
            <div><strong>Orang Tua/Wali:</strong> ${student.namaOrtu || "-"} (${student.pekerjaanOrtu || "-"})</div>
            <div><strong>Alamat:</strong> ${student.alamat || "-"}</div>
            <div><strong>Tanggal Daftar:</strong> ${student.tanggalDaftar || "-"}</div>
        `;

        const berkasLabels = {
            kartuKeluarga: "Kartu Keluarga (KK)",
            aktaKelahiran: "Akta Kelahiran",
            ijazahSkl: "Ijazah / SKL",
            kartuIdentitas: "Kartu Identitas / NISN",
            sertifikatPrestasi: "Sertifikat Prestasi"
        };
        const berkasObj = student.berkas || {};
        document.getElementById("stuDashBerkas").innerHTML = Object.entries(berkasLabels).map(([key, label]) => {
            const item = berkasObj[key] || { status: "Menunggu", verified: false };
            const icon = item.verified ? "✅" : (item.status === "Ditolak" ? "❌" : (item.status === "N/A" ? "➖" : "⏳"));
            return `<div style="display:flex; justify-content:space-between; border-bottom:1px dashed var(--border-color); padding:4px 0;">
                <span>${icon} ${label}</span>
                <strong>${item.status || "Menunggu"}</strong>
            </div>`;
        }).join("");
    }

    function openStudentPortal() {
        const authContainer = document.getElementById("authContainer");
        const appWrapper = document.getElementById("appWrapper");
        const studentPortal = document.getElementById("studentPortal");
        if (!studentPortal) return;

        if (authContainer) authContainer.style.display = "none";
        if (appWrapper) appWrapper.style.display = "none";
        studentPortal.style.display = "block";

        const settings = window.ppdbStore ? window.ppdbStore.getSettings() : null;
        const schoolEl = document.getElementById("studentPortalSchoolName");
        if (schoolEl && settings) {
            schoolEl.textContent = `${settings.namaSekolah || "SMAN 01 NUSANTARA"} • Tahun Ajaran ${settings.tahunAjaran || "2026/2027"}`;
        }

        const current = getStudentSession();
        if (current) {
            const latest = window.ppdbStore ? window.ppdbStore.getPendaftarById(current.id) : current;
            renderStudentDashboard(latest || current);
        } else {
            document.getElementById("studentGate").style.display = "block";
            document.getElementById("studentDashboard").style.display = "none";
        }
    }

    function closeStudentPortalToAdmin() {
        const studentPortal = document.getElementById("studentPortal");
        if (studentPortal) studentPortal.style.display = "none";
        if (typeof checkAuthState === "function") {
            checkAuthState();
        }
    }

    function setupStudentPortal() {
        const btnFromAuth = document.getElementById("btnOpenStudentPortalFromAuth");
        const btnFromSidebar = document.getElementById("btnSwitchToStudent");
        const btnToAdmin = document.getElementById("btnSwitchToAdmin");

        // Role picker on main login screen (#authContainer)
        const authRolePicker = document.getElementById("authRolePicker");
        const authSubtitleText = document.getElementById("authSubtitleText");
        const roleTabSiswa = document.getElementById("roleTabSiswa");
        const roleTabAdmin = document.getElementById("roleTabAdmin");
        const authStudentPanel = document.getElementById("authStudentPanel");
        const authAdminPanel = document.getElementById("authAdminPanel");
        const btnBackFromStudent = document.getElementById("btnBackFromStudentAuth");
        const btnBackFromAdmin = document.getElementById("btnBackFromAdminAuth");

        function showAuthStep(step) {
            if (!authRolePicker || !authStudentPanel || !authAdminPanel) return;
            authRolePicker.style.display = step === "picker" ? "flex" : "none";
            authStudentPanel.style.display = step === "siswa" ? "block" : "none";
            authAdminPanel.style.display = step === "admin" ? "block" : "none";
            if (authSubtitleText) {
                if (step === "siswa") authSubtitleText.textContent = "Login atau Daftar sebagai Calon Siswa PPDB";
                else if (step === "admin") authSubtitleText.textContent = "Login Panel Administrasi Panitia PPDB";
                else authSubtitleText.textContent = "Pilih jenis akun untuk masuk ke sistem";
            }
        }

        if (roleTabSiswa) roleTabSiswa.addEventListener("click", () => showAuthStep("siswa"));
        if (roleTabAdmin) roleTabAdmin.addEventListener("click", () => showAuthStep("admin"));
        if (btnBackFromStudent) btnBackFromStudent.addEventListener("click", () => showAuthStep("picker"));
        if (btnBackFromAdmin) btnBackFromAdmin.addEventListener("click", () => showAuthStep("picker"));

        const btnAuthStudentReg = document.getElementById("btnAuthStudentRegister");
        if (btnAuthStudentReg) {
            btnAuthStudentReg.addEventListener("click", () => {
                saveStudentSession(null);
                openStudentPortal();
                const tabRegBtn = document.getElementById("tabBtnStudentRegister");
                if (tabRegBtn) tabRegBtn.click();
            });
        }

        const btnAuthStudentDemo = document.getElementById("btnAuthStudentDemo");
        if (btnAuthStudentDemo) {
            btnAuthStudentDemo.addEventListener("click", () => {
                document.getElementById("authStudentIdentifier").value = "0081234501";
                if (typeof showToast === "function") showToast("NISN contoh (0081234501) diisi.", "info");
            });
        }

        const authStudentLoginForm = document.getElementById("authStudentLoginForm");
        if (authStudentLoginForm) {
            authStudentLoginForm.addEventListener("submit", async (e) => {
                e.preventDefault();
                const identifier = document.getElementById("authStudentIdentifier").value.trim();
                const btn = document.getElementById("btnAuthStudentLogin");
                btn.disabled = true;
                btn.textContent = "Mencari...";
                try {
                    let student = null;
                    if (window.location.protocol.startsWith("http")) {
                        const res = await fetch("/api/siswa/login", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ identifier })
                        });
                        const data = await res.json().catch(() => ({}));
                        if (!res.ok) throw new Error(data.error || "Data siswa tidak ditemukan.");
                        student = data;
                    } else {
                        student = window.ppdbStore.getPendaftarById(identifier);
                        if (!student) throw new Error("Data siswa tidak ditemukan.");
                    }
                    saveStudentSession(student);
                    openStudentPortal();
                    if (typeof showToast === "function") showToast(`Selamat datang, ${student.nama}!`, "success");
                } catch (err) {
                    if (typeof showToast === "function") showToast(err.message, "error");
                    else alert(err.message);
                } finally {
                    btn.disabled = false;
                    btn.textContent = "🔍 Masuk sebagai Siswa";
                }
            });
        }

        if (btnFromAuth) btnFromAuth.addEventListener("click", openStudentPortal);
        if (btnFromSidebar) btnFromSidebar.addEventListener("click", openStudentPortal);
        if (btnToAdmin) {
            btnToAdmin.addEventListener("click", () => {
                closeStudentPortalToAdmin();
                showAuthStep("admin");
            });
        }

        // Restore student session on reload if not logged in as admin
        if (getStudentSession() && !(window.ppdbAuth && window.ppdbAuth.isLoggedIn())) {
            openStudentPortal();
        }

        // Tabs: Daftar Baru vs Cek Status
        const tabReg = document.getElementById("tabBtnStudentRegister");
        const tabLogin = document.getElementById("tabBtnStudentLogin");
        const regForm = document.getElementById("studentRegisterForm");
        const loginForm = document.getElementById("studentLoginForm");

        if (tabReg && tabLogin && regForm && loginForm) {
            tabReg.addEventListener("click", () => {
                regForm.style.display = "block";
                loginForm.style.display = "none";
                tabReg.className = "btn btn-primary";
                tabLogin.className = "btn btn-glass";
            });
            tabLogin.addEventListener("click", () => {
                regForm.style.display = "none";
                loginForm.style.display = "block";
                tabLogin.className = "btn btn-primary";
                tabReg.className = "btn btn-glass";
            });
        }

        // Demo fill login siswa
        const btnDemoFill = document.getElementById("btnStudentDemoFill");
        if (btnDemoFill) {
            btnDemoFill.addEventListener("click", () => {
                document.getElementById("stuLoginIdentifier").value = "0081234501";
                if (typeof showToast === "function") showToast("NISN contoh (0081234501) diisi.", "info");
            });
        }

        // Submit Pendaftaran Siswa Baru
        if (regForm) {
            const errorBox = document.getElementById("studentRegErrorBox");

            function validateStudentPayloadClient(payload) {
                const errs = [];
                if (!payload.nama || payload.nama.length < 3 || /^\d+$/.test(payload.nama)) {
                    errs.push("Nama lengkap minimal 3 huruf dan tidak boleh hanya angka.");
                }
                if (!/^\d{10}$/.test(payload.nisn || "")) {
                    errs.push("NISN wajib terdiri dari tepat 10 digit angka.");
                }
                if (payload.nik && !/^\d{16}$/.test(payload.nik)) {
                    errs.push("NIK harus terdiri dari tepat 16 digit angka (atau kosongkan jika belum ada).");
                }
                const tgl = new Date(payload.tanggalLahir);
                const now = new Date();
                if (Number.isNaN(tgl.getTime()) || tgl > now) {
                    errs.push("Tanggal lahir tidak valid atau berada di masa depan.");
                } else {
                    const age = (now - tgl) / (1000 * 60 * 60 * 24 * 365.25);
                    if (age < 12 || age > 22) {
                        errs.push("Usia calon siswa harus antara 12 hingga 22 tahun.");
                    }
                }
                if (!payload.asalSekolah || payload.asalSekolah.length < 3) {
                    errs.push("Asal sekolah wajib diisi minimal 3 karakter.");
                }
                const jarak = Number(payload.jarakMeter);
                if (Number.isNaN(jarak) || jarak < 0 || jarak > 100000) {
                    errs.push("Jarak domisili harus antara 0 hingga 100.000 meter.");
                }
                const rapor = Number(payload.nilaiRapor);
                if (payload.nilaiRapor === "" || Number.isNaN(rapor) || rapor < 0 || rapor > 100) {
                    errs.push("Nilai rapor harus berada pada rentang 0 sampai 100.");
                }
                const prestasi = Number(payload.nilaiPrestasi || 0);
                if (Number.isNaN(prestasi) || prestasi < 0 || prestasi > 30) {
                    errs.push("Nilai prestasi harus berada pada rentang 0 sampai 30.");
                }
                const telpClean = (payload.telepon || "").replace(/[\s-]/g, "");
                if (!/^(\+62|62|0)[0-9]{8,13}$/.test(telpClean)) {
                    errs.push("No. Telepon / WhatsApp harus 9–15 digit angka (diawali 0, 62, atau +62).");
                }
                if (!payload.namaOrtu || payload.namaOrtu.length < 2) {
                    errs.push("Nama orang tua / wali wajib diisi.");
                }
                if (!payload.alamat || payload.alamat.length < 5) {
                    errs.push("Alamat lengkap wajib diisi minimal 5 karakter.");
                }
                return errs;
            }

            regForm.addEventListener("submit", async (e) => {
                e.preventDefault();
                if (errorBox) {
                    errorBox.style.display = "none";
                    errorBox.innerHTML = "";
                }

                const btn = document.getElementById("btnSubmitStudentReg");
                const payload = {
                    nama: document.getElementById("stuRegNama").value.trim(),
                    nisn: document.getElementById("stuRegNisn").value.trim(),
                    nik: document.getElementById("stuRegNik").value.trim(),
                    jenisKelamin: document.getElementById("stuRegJk").value,
                    tempatLahir: document.getElementById("stuRegTempatLahir").value.trim(),
                    tanggalLahir: document.getElementById("stuRegTanggalLahir").value,
                    asalSekolah: document.getElementById("stuRegAsalSekolah").value.trim(),
                    jalur: document.getElementById("stuRegJalur").value,
                    jarakMeter: document.getElementById("stuRegJarak").value,
                    nilaiRapor: document.getElementById("stuRegRapor").value,
                    nilaiPrestasi: document.getElementById("stuRegPrestasi").value || 0,
                    telepon: document.getElementById("stuRegTelepon").value.trim(),
                    namaOrtu: document.getElementById("stuRegNamaOrtu").value.trim(),
                    pekerjaanOrtu: document.getElementById("stuRegPekerjaanOrtu").value.trim() || "-",
                    alamat: document.getElementById("stuRegAlamat").value.trim()
                };

                const clientErrors = validateStudentPayloadClient(payload);
                if (clientErrors.length > 0) {
                    if (errorBox) {
                        errorBox.innerHTML = `<strong>Periksa kembali data pendaftaran:</strong><ul style="margin:6px 0 0 18px;">${clientErrors.map(m => `<li>${m}</li>`).join("")}</ul>`;
                        errorBox.style.display = "block";
                    }
                    if (typeof showToast === "function") showToast(clientErrors[0], "error");
                    return;
                }

                btn.disabled = true;
                btn.textContent = "Memvalidasi & Menyimpan...";

                try {
                    let created = null;
                    if (window.location.protocol.startsWith("http")) {
                        const res = await fetch("/api/pendaftar", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify(payload)
                        });
                        const data = await res.json().catch(() => ({}));
                        if (!res.ok) {
                            if (data.fieldErrors && errorBox) {
                                const msgs = Object.values(data.fieldErrors);
                                errorBox.innerHTML = `<strong>Validasi server gagal:</strong><ul style="margin:6px 0 0 18px;">${msgs.map(m => `<li>${m}</li>`).join("")}</ul>`;
                                errorBox.style.display = "block";
                            }
                            throw new Error(data.error || "Gagal mengirim pendaftaran.");
                        }
                        created = data;
                        await window.ppdbStore.syncFromServer();
                    } else {
                        created = window.ppdbStore.addPendaftar(payload);
                    }

                    saveStudentSession(created);
                    renderStudentDashboard(created);
                    regForm.reset();
                    if (typeof showToast === "function") {
                        showToast(`Pendaftaran valid & tersimpan! No. Daftar: ${created.noDaftar}`, "success");
                    }
                } catch (err) {
                    if (typeof showToast === "function") showToast(err.message, "error");
                    else alert(err.message);
                } finally {
                    btn.disabled = false;
                    btn.textContent = "✅ Kirim Pendaftaran PPDB";
                }
            });
        }

        // Submit Login / Cek Status Siswa
        if (loginForm) {
            loginForm.addEventListener("submit", async (e) => {
                e.preventDefault();
                const identifier = document.getElementById("stuLoginIdentifier").value.trim();
                const btn = document.getElementById("btnSubmitStudentLogin");
                btn.disabled = true;
                btn.textContent = "Mencari...";

                try {
                    let student = null;
                    if (window.location.protocol.startsWith("http")) {
                        const res = await fetch("/api/siswa/login", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ identifier })
                        });
                        const data = await res.json().catch(() => ({}));
                        if (!res.ok) throw new Error(data.error || "Data siswa tidak ditemukan.");
                        student = data;
                    } else {
                        student = window.ppdbStore.getPendaftarById(identifier);
                        if (!student) throw new Error("Data siswa tidak ditemukan.");
                    }

                    saveStudentSession(student);
                    renderStudentDashboard(student);
                    if (typeof showToast === "function") {
                        showToast(`Selamat datang, ${student.nama}!`, "success");
                    }
                } catch (err) {
                    if (typeof showToast === "function") showToast(err.message, "error");
                    else alert(err.message);
                } finally {
                    btn.disabled = false;
                    btn.textContent = "🔍 Cek Status Pendaftaran";
                }
            });
        }

        // Dashboard actions
        const btnRefresh = document.getElementById("btnRefreshStudentStatus");
        if (btnRefresh) {
            btnRefresh.addEventListener("click", async () => {
                const current = getStudentSession();
                if (!current) return;
                if (window.ppdbStore && window.ppdbStore.syncFromServer) {
                    await window.ppdbStore.syncFromServer();
                }
                const updated = window.ppdbStore.getPendaftarById(current.id);
                if (updated) {
                    saveStudentSession(updated);
                    renderStudentDashboard(updated);
                    if (typeof showToast === "function") showToast("Status pendaftaran diperbarui.", "info");
                }
            });
        }

        const btnPrint = document.getElementById("btnPrintStudentCard");
        if (btnPrint) {
            btnPrint.addEventListener("click", () => window.print());
        }

        const btnStudentLogout = document.getElementById("btnStudentLogout");
        if (btnStudentLogout) {
            btnStudentLogout.addEventListener("click", () => {
                saveStudentSession(null);
                document.getElementById("studentDashboard").style.display = "none";
                document.getElementById("studentGate").style.display = "block";
                if (typeof showToast === "function") showToast("Keluar dari sesi siswa.", "info");
            });
        }
    }

    document.addEventListener("DOMContentLoaded", setupStudentPortal);
    window.openStudentPortal = openStudentPortal;
})();
