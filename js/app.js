/**
 * Main Application Logic for Sistem Admin Panel PPDB
 * Routing, View Controllers, Modals, Forms, and User Interactions
 */

document.addEventListener("DOMContentLoaded", async () => {
    // Sinkronkan data dari database SQLite backend jika berjalan via HTTP server
    await window.ppdbStore.syncFromServer();

    // Check initial auth state
    checkAuthState();

    // Setup global store listener
    window.addEventListener("ppdb:data-changed", () => {
        refreshCurrentView();
        updateDashboardMetrics();
    });

    window.addEventListener("ppdb:quotas-changed", () => {
        updateQuotaBars();
        if (currentView === "seleksi") renderSeleksiTable();
    });

    // Initialize application components
    initApp();
});

let currentView = "dashboard";
let pendaftarCurrentPage = 1;
const ITEMS_PER_PAGE = 8;
let selectedStudentForVerify = null;

function checkAuthState() {
    const authContainer = document.getElementById("authContainer");
    const appWrapper = document.getElementById("appWrapper");

    if (window.ppdbAuth.isLoggedIn()) {
        authContainer.style.display = "none";
        appWrapper.style.display = "flex";
        
        // Update user profile snippet in sidebar
        const user = window.ppdbAuth.getCurrentUser();
        document.getElementById("sidebarUserName").textContent = user.nama || "Admin Panitia";
        document.getElementById("sidebarUserRole").textContent = user.role || "Panitia PPDB";
        const avatarEl = document.getElementById("sidebarUserAvatar");
        if (avatarEl && user.avatar) {
            avatarEl.src = user.avatar;
        }
    } else {
        authContainer.style.display = "flex";
        appWrapper.style.display = "none";
    }
}

function initApp() {
    // Current date display in topbar
    updateTopbarDate();

    // Setup Sidebar Nav Links
    setupNavigation();

    // Setup Auth Forms
    setupAuthEvents();

    // Setup Dashboard
    initDashboard();

    // Setup Data Pendaftar Table & Filters
    setupPendaftarView();

    // Setup Form View & Client-Side Validation
    setupFormView();

    // Setup Verifikasi
    setupVerifikasiView();

    // Setup Seleksi
    setupSeleksiView();

    // Setup Pengumuman
    setupPengumumanView();

    // Setup Laporan
    setupLaporanView();

    // Setup Pengaturan
    setupPengaturanView();

    // Setup Modals
    setupModals();

    // Mobile & Desktop Sidebar Toggle & Esc Key
    setupSidebarToggle();

    // Initial Routing based on URL hash or query params
    handleInitialRoute();
}

function updateTopbarDate() {
    const el = document.getElementById("topbarDate");
    if (!el) return;
    const now = new Date();
    const options = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
    el.textContent = now.toLocaleDateString('id-ID', options);
}

// --- Navigation & Routing ---

function setupNavigation() {
    const navLinks = document.querySelectorAll(".nav-link[data-view]");
    navLinks.forEach(link => {
        link.addEventListener("click", (e) => {
            e.preventDefault();
            const targetView = link.getAttribute("data-view");
            const subView = link.getAttribute("data-subview") || null;
            navigateTo(targetView, subView);

            // Close mobile sidebar if open
            closeMobileSidebar();
        });
    });
}

function navigateTo(viewName, subParam = null) {
    currentView = viewName;

    // Update active class on sidebar
    document.querySelectorAll(".nav-link").forEach(l => l.classList.remove("active"));
    const activeLink = document.querySelector(`.nav-link[data-view="${viewName}"]`);
    if (activeLink) activeLink.classList.add("active");

    // Hide all view sections, show target
    document.querySelectorAll(".view-section").forEach(sec => sec.classList.remove("active"));
    const targetSection = document.getElementById(`view-${viewName}`);
    if (targetSection) {
        targetSection.classList.add("active");
    }

    // Update breadcrumb
    const breadcrumbCurrent = document.getElementById("breadcrumbCurrent");
    if (breadcrumbCurrent) {
        const viewTitles = {
            dashboard: "Dashboard Ringkasan",
            pendaftar: "Data Tabel (Master)",
            form: "Form (Input/Edit) Pendaftaran",
            verifikasi: "Verifikasi Berkas Calon Siswa",
            seleksi: "Seleksi & Perankingan Kuota",
            pengumuman: "Pengumuman Hasil Seleksi",
            laporan: "Laporan & Rekapitulasi PPDB",
            pengaturan: "Pengaturan Sistem & Kuota"
        };
        breadcrumbCurrent.textContent = viewTitles[viewName] || "Dashboard";
    }

    // Trigger view-specific render
    if (viewName === "dashboard") {
        updateDashboardMetrics();
        window.ppdbCharts.updateAll();
    } else if (viewName === "pendaftar") {
        renderPendaftarTable();
    } else if (viewName === "form") {
        if (subParam) {
            loadStudentIntoForm(subParam);
        }
    } else if (viewName === "verifikasi") {
        if (subParam) {
            document.querySelectorAll(".verif-filter-tab").forEach(tab => {
                tab.classList.toggle("active", tab.getAttribute("data-filter") === subParam);
            });
        }
        renderVerifikasiList();
    } else if (viewName === "seleksi") {
        renderSeleksiTable();
    } else if (viewName === "pengumuman") {
        renderPengumumanList();
    } else if (viewName === "laporan") {
        renderLaporanStats();
    } else if (viewName === "pengaturan") {
        loadSettingsForm();
    }

    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
}

function handleInitialRoute() {
    const pathname = window.location.pathname.toLowerCase();
    const urlParams = new URLSearchParams(window.location.search);
    const editId = urlParams.get("edit") || urlParams.get("id");
    const viewParam = urlParams.get("view");
    const hash = window.location.hash.replace("#", "");

    if (editId) {
        openEditStudentFormPage(editId);
    } else if (viewParam) {
        navigateTo(viewParam);
    } else if (hash && ["dashboard", "pendaftar", "form", "laporan", "verifikasi", "seleksi", "pengumuman", "pengaturan"].includes(hash)) {
        navigateTo(hash);
    } else if (pathname.endsWith("form.html")) {
        navigateTo("form");
    } else if (pathname.endsWith("tabel.html") || pathname.endsWith("pendaftar.html")) {
        navigateTo("pendaftar");
    } else if (pathname.endsWith("laporan.html")) {
        navigateTo("laporan");
    } else if (pathname.endsWith("dashboard.html")) {
        navigateTo("dashboard");
    }
}

function refreshCurrentView() {
    navigateTo(currentView);
}

// --- Auth Events ---

function setupAuthEvents() {
    const loginForm = document.getElementById("loginForm");
    const demoFillBtn = document.getElementById("btnDemoFill");
    const logoutBtn = document.getElementById("btnLogout");

    if (demoFillBtn) {
        demoFillBtn.addEventListener("click", () => {
            document.getElementById("loginEmail").value = "rizky123@gmail.com";
            document.getElementById("loginPassword").value = "admin123";
            showToast("Kredensial demo panitia telah diisi.", "info");
        });
    }

    const quickLoginBtn = document.getElementById("btnQuickLogin");
    if (quickLoginBtn) {
        quickLoginBtn.addEventListener("click", async () => {
            document.getElementById("loginEmail").value = "rizky123@gmail.com";
            document.getElementById("loginPassword").value = "admin123";
            quickLoginBtn.disabled = true;
            quickLoginBtn.textContent = "Masuk...";
            try {
                await window.ppdbAuth.login("rizky123@gmail.com", "admin123", true);
                showToast("Berhasil masuk ke panel admin PPDB!", "success");
                checkAuthState();
                navigateTo("dashboard");
            } catch (err) {
                showToast(err.message, "error");
            } finally {
                quickLoginBtn.disabled = false;
                quickLoginBtn.textContent = "⚡ Masuk Langsung";
            }
        });
    }

    if (loginForm) {
        loginForm.addEventListener("submit", async (e) => {
            e.preventDefault();
            const email = document.getElementById("loginEmail").value;
            const password = document.getElementById("loginPassword").value;
            const remember = document.getElementById("rememberMe") ? document.getElementById("rememberMe").checked : true;
            const submitBtn = loginForm.querySelector("button[type='submit']");

            submitBtn.disabled = true;
            submitBtn.textContent = "Memverifikasi...";

            try {
                await window.ppdbAuth.login(email, password, remember);
                showToast("Selamat datang kembali, Panitia PPDB!", "success");
                checkAuthState();
                navigateTo("dashboard");
            } catch (err) {
                showToast(err.message, "error");
            } finally {
                submitBtn.disabled = false;
                submitBtn.textContent = "Masuk ke Panel Admin";
            }
        });
    }

    if (logoutBtn) {
        logoutBtn.addEventListener("click", () => {
            if (confirm("Apakah Anda yakin ingin keluar dari panel admin PPDB?")) {
                window.ppdbAuth.logout();
                checkAuthState();
                showToast("Anda telah berhasil logout.", "info");
            }
        });
    }
}

// --- Dashboard View ---

function initDashboard() {
    updateDashboardMetrics();
    window.ppdbCharts.init();
    updateQuotaBars();
    renderRecentApplicants();
}

function updateDashboardMetrics() {
    const stats = window.ppdbStore.getStats();

    const elTotal = document.getElementById("statTotalPendaftar");
    const elVerified = document.getElementById("statTerverifikasi");
    const elPending = document.getElementById("statMenungguVerifikasi");
    const elRejected = document.getElementById("statDitolak");
    const elAccepted = document.getElementById("statDiterima");

    if (elTotal) elTotal.textContent = stats.total;
    if (elVerified) elVerified.textContent = stats.terverifikasi;
    if (elPending) elPending.textContent = stats.menunggu;
    if (elRejected) elRejected.textContent = stats.ditolak;
    if (elAccepted) elAccepted.textContent = stats.diterima;

    // Badges in sidebar
    const badgePending = document.getElementById("badgePendingNav");
    if (badgePending) {
        badgePending.textContent = stats.menunggu;
        badgePending.style.display = stats.menunggu > 0 ? "inline-block" : "none";
    }

    const badgeTotal = document.getElementById("badgeTotalNav");
    if (badgeTotal) badgeTotal.textContent = stats.total;

    renderRecentApplicants();
}

function updateQuotaBars() {
    const quotas = window.ppdbStore.getQuotas();
    const all = window.ppdbStore.getAllPendaftar();

    const tracks = [
        { key: "zonasi", name: "Zonasi", quota: quotas.zonasi, color: "#06b6d4" },
        { key: "prestasi", name: "Prestasi", quota: quotas.prestasi, color: "#f59e0b" },
        { key: "afirmasi", name: "Afirmasi", quota: quotas.afirmasi, color: "#8b5cf6" },
        { key: "perpindahan", name: "Perpindahan", quota: quotas.perpindahan, color: "#10b981" }
    ];

    const container = document.getElementById("quotaBarsContainer");
    if (!container) return;

    container.innerHTML = tracks.map(t => {
        const count = all.filter(p => p.jalur.toLowerCase() === t.name.toLowerCase() && p.statusSeleksi === "Diterima").length;
        const totalApplicantTrack = all.filter(p => p.jalur.toLowerCase() === t.name.toLowerCase()).length;
        const pct = Math.min(100, Math.round((count / (t.quota || 1)) * 100));

        return `
            <div class="quota-item">
                <div class="quota-item-header">
                    <span>Jalur ${t.name}</span>
                    <span style="color: ${t.color}">${count} / ${t.quota} Terisi (${pct}%)</span>
                </div>
                <div class="quota-bar-track">
                    <div class="quota-bar-fill" style="width: ${pct}%; background: ${t.color}"></div>
                </div>
                <div style="font-size: 11px; color: var(--text-subtle); margin-top: 6px; display: flex; justify-content: space-between;">
                    <span>Total pelamar: ${totalApplicantTrack}</span>
                    <span>Sisa kuota: ${Math.max(0, t.quota - count)}</span>
                </div>
            </div>
        `;
    }).join("");
}

function renderRecentApplicants() {
    const all = window.ppdbStore.getAllPendaftar();
    const tbody = document.getElementById("recentApplicantsTableBody");
    if (!tbody) return;

    const recent = all.slice(0, 5);

    if (recent.length === 0) {
        tbody.innerHTML = `<tr><td colspan="6" style="text-align: center; color: var(--text-muted); padding: 24px;">Belum ada calon siswa terdaftar.</td></tr>`;
        return;
    }

    tbody.innerHTML = recent.map((p, index) => {
        return `
            <tr>
                <td style="font-weight: 600; color: var(--text-subtle);">${String(index + 1).padStart(2, '0')}</td>
                <td>
                    <div style="font-weight: 700; color: #fff;">${escapeHtml(p.nama)}</div>
                    <div style="font-size: 11px; color: var(--text-muted);">NISN: ${p.nisn} • ${escapeHtml(p.asalSekolah)}</div>
                </td>
                <td><span class="badge badge-${p.jalur.toLowerCase()}">${p.jalur}</span></td>
                <td><span style="font-weight: 700; color: #93c5fd;">${p.skorAkhir.toFixed(2)}</span></td>
                <td>${getStatusBadge(p.statusVerifikasi)}</td>
                <td>
                    <button class="btn btn-glass btn-sm" onclick="openDetailModal('${p.id}')">
                        Detail
                    </button>
                </td>
            </tr>
        `;
    }).join("");
}

// --- Data Pendaftar View (Full CRUD) ---

function setupPendaftarView() {
    const searchInput = document.getElementById("pendaftarSearchInput");
    const jalurFilter = document.getElementById("pendaftarJalurFilter");
    const statusFilter = document.getElementById("pendaftarStatusFilter");
    const sortFilter = document.getElementById("pendaftarSortFilter");
    const btnExportCSV = document.getElementById("btnExportCSVPendaftar");
    const btnAdd = document.getElementById("btnAddPendaftar");

    if (searchInput) {
        searchInput.addEventListener("input", () => {
            pendaftarCurrentPage = 1;
            renderPendaftarTable();
        });
    }

    if (jalurFilter) {
        jalurFilter.addEventListener("change", () => {
            pendaftarCurrentPage = 1;
            renderPendaftarTable();
        });
    }

    if (statusFilter) {
        statusFilter.addEventListener("change", () => {
            pendaftarCurrentPage = 1;
            renderPendaftarTable();
        });
    }

    if (sortFilter) {
        sortFilter.addEventListener("change", () => {
            renderPendaftarTable();
        });
    }

    if (btnExportCSV) {
        btnExportCSV.addEventListener("click", () => {
            window.ppdbStore.exportCSV();
            showToast("File data pendaftar CSV berhasil diunduh.", "success");
        });
    }

    if (btnAdd) {
        btnAdd.addEventListener("click", () => {
            openAddStudentFormPage();
        });
    }
}

function getFilteredPendaftar() {
    const all = window.ppdbStore.getAllPendaftar();
    const query = (document.getElementById("pendaftarSearchInput")?.value || "").toLowerCase().trim();
    const jalur = document.getElementById("pendaftarJalurFilter")?.value || "Semua";
    const status = document.getElementById("pendaftarStatusFilter")?.value || "Semua";
    const sortBy = document.getElementById("pendaftarSortFilter")?.value || "latest";

    let filtered = all.filter(p => {
        const matchQuery = !query || 
            p.nama.toLowerCase().includes(query) || 
            p.nisn.includes(query) || 
            p.noDaftar.toLowerCase().includes(query) ||
            p.asalSekolah.toLowerCase().includes(query);

        const matchJalur = jalur === "Semua" || p.jalur === jalur;
        const matchStatus = status === "Semua" || p.statusVerifikasi === status;

        return matchQuery && matchJalur && matchStatus;
    });

    // Sorting
    filtered.sort((a, b) => {
        if (sortBy === "latest") return b.id.localeCompare(a.id);
        if (sortBy === "oldest") return a.id.localeCompare(b.id);
        if (sortBy === "name_asc") return a.nama.localeCompare(b.nama);
        if (sortBy === "score_desc") return b.skorAkhir - a.skorAkhir;
        if (sortBy === "distance_asc") return a.jarakMeter - b.jarakMeter;
        return 0;
    });

    return filtered;
}

function renderPendaftarTable() {
    const filtered = getFilteredPendaftar();
    const tbody = document.getElementById("pendaftarTableBody");
    const totalCountEl = document.getElementById("pendaftarTotalCount");
    const paginationContainer = document.getElementById("pendaftarPagination");

    if (totalCountEl) totalCountEl.textContent = `${filtered.length} Calon Siswa Ditemukan`;

    if (!tbody) return;

    if (filtered.length === 0) {
        tbody.innerHTML = `<tr><td colspan="9" style="text-align: center; color: var(--text-muted); padding: 36px;">Tidak ada data calon siswa yang sesuai kriteria pencarian/filter.</td></tr>`;
        if (paginationContainer) paginationContainer.innerHTML = "";
        return;
    }

    // Pagination slice
    const totalPages = Math.ceil(filtered.length / ITEMS_PER_PAGE);
    if (pendaftarCurrentPage > totalPages) pendaftarCurrentPage = totalPages;
    const startIndex = (pendaftarCurrentPage - 1) * ITEMS_PER_PAGE;
    const pageItems = filtered.slice(startIndex, startIndex + ITEMS_PER_PAGE);

    tbody.innerHTML = pageItems.map((p, idx) => {
        const rowNo = startIndex + idx + 1;
        return `
            <tr>
                <td style="font-weight: 600; color: var(--text-subtle);">${rowNo}</td>
                <td style="font-family: monospace; font-size: 12px; color: #93c5fd;">${p.noDaftar}</td>
                <td>
                    <div style="font-weight: 700; color: #fff;">${escapeHtml(p.nama)}</div>
                    <div style="font-size: 11px; color: var(--text-muted);">NISN: ${p.nisn} • ${p.jenisKelamin}</div>
                </td>
                <td style="color: var(--text-muted); font-size: 12px;">${escapeHtml(p.asalSekolah)}</td>
                <td><span class="badge badge-${p.jalur.toLowerCase()}">${p.jalur}</span></td>
                <td>
                    <span style="font-weight: 700; color: #60a5fa;">${p.skorAkhir.toFixed(2)}</span>
                    <div style="font-size: 10px; color: var(--text-subtle);">Rapor: ${p.nilaiRapor}</div>
                </td>
                <td>${getStatusBadge(p.statusVerifikasi)}</td>
                <td>${getSeleksiBadge(p.statusSeleksi)}</td>
                <td>
                    <div class="action-btns">
                        <button class="btn btn-glass btn-icon" title="Detail Siswa" onclick="openDetailModal('${p.id}')">
                            <svg fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/></svg>
                        </button>
                        <button class="btn btn-glass btn-icon" title="Edit Data Siswa" onclick="openEditStudentFormPage('${p.id}')">
                            <svg fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
                        </button>
                        <button class="btn btn-glass btn-icon" title="Hapus Data Siswa" style="color: var(--status-danger-text);" onclick="openDeleteModal('${p.id}')">
                            <svg fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
                        </button>
                    </div>
                </td>
            </tr>
        `;
    }).join("");

    // Render pagination
    if (paginationContainer) {
        let pageBtns = `
            <button class="btn-page" ${pendaftarCurrentPage === 1 ? 'disabled' : ''} onclick="changePendaftarPage(${pendaftarCurrentPage - 1})">❮</button>
        `;
        for (let i = 1; i <= totalPages; i++) {
            if (i === 1 || i === totalPages || (i >= pendaftarCurrentPage - 1 && i <= pendaftarCurrentPage + 1)) {
                pageBtns += `<button class="btn-page ${i === pendaftarCurrentPage ? 'active' : ''}" onclick="changePendaftarPage(${i})">${i}</button>`;
            } else if (i === pendaftarCurrentPage - 2 || i === pendaftarCurrentPage + 2) {
                pageBtns += `<span style="padding: 0 4px; color: var(--text-subtle);">...</span>`;
            }
        }
        pageBtns += `
            <button class="btn-page" ${pendaftarCurrentPage === totalPages ? 'disabled' : ''} onclick="changePendaftarPage(${pendaftarCurrentPage + 1})">❯</button>
        `;
        paginationContainer.innerHTML = pageBtns;
    }
}

function changePendaftarPage(page) {
    pendaftarCurrentPage = page;
    renderPendaftarTable();
    const tableEl = document.querySelector("#view-pendaftar .table-card") || document.getElementById("view-pendaftar");
    if (tableEl) {
        const topbarHeight = 72;
        const targetY = tableEl.getBoundingClientRect().top + window.pageYOffset - topbarHeight - 16;
        window.scrollTo({ top: Math.max(0, targetY), behavior: "smooth" });
    }
}

// ==========================================================================
// FORM (INPUT / EDIT) CONTROLLER & JAVASCRIPT VALIDATION MODULE
// ==========================================================================

let currentEditingStudentId = null;

function setupFormView() {
    const form = document.getElementById("pageStudentForm");
    const jalurSelect = document.getElementById("pageInputJalur");
    const resetBtn = document.getElementById("btnResetFormView");

    // Dynamic show/hide Nilai Prestasi field
    if (jalurSelect) {
        jalurSelect.addEventListener("change", (e) => {
            const group = document.getElementById("pageGroupNilaiPrestasi");
            if (group) group.style.display = e.target.value === "Prestasi" ? "block" : "none";
            validateSingleField("pageInputJalur");
        });
    }

    if (resetBtn) {
        resetBtn.addEventListener("click", () => {
            resetStudentFormView();
            showToast("Formulir pendaftaran telah dibersihkan.", "info");
        });
    }

    // Interactive Testing Buttons for Lecturer / Grading
    const btnEmpty = document.getElementById("btnTestEmpty");
    const btnNegative = document.getElementById("btnTestNegative");
    const btnBadFormat = document.getElementById("btnTestBadFormat");
    const btnValid = document.getElementById("btnTestValid");

    if (btnEmpty) {
        btnEmpty.addEventListener("click", () => {
            resetStudentFormView();
            handleFormSubmit(new Event("submit"));
        });
    }

    if (btnNegative) {
        btnNegative.addEventListener("click", () => {
            fillTestData({
                nama: "Budi Santoso",
                jk: "Laki-laki",
                nisn: "0081234567",
                nik: "3171012304080001",
                tempatLahir: "Jakarta",
                tanggalLahir: "2010-05-14",
                asalSekolah: "SMP Negeri 1 Jakarta",
                jalur: "Prestasi",
                jarak: "-500",        // ANGKA NEGATIF
                nilaiRapor: "-15.5",   // ANGKA NEGATIF
                nilaiPrestasi: "-5.0", // ANGKA NEGATIF
                telepon: "081234567890",
                namaOrtu: "Santoso",
                pekerjaanOrtu: "Wiraswasta",
                alamat: "Jl. Merdeka No. 45 Jakarta Pusat"
            });
            handleFormSubmit(new Event("submit"));
            showToast("Diisi dengan angka negatif (jarak & nilai < 0) untuk menguji validasi JavaScript.", "warning");
        });
    }

    if (btnBadFormat) {
        btnBadFormat.addEventListener("click", () => {
            fillTestData({
                nama: "Ahmad123!@#",    // FORMAT SALAH (HURUF + ANGKA & SIMBOL)
                jk: "Laki-laki",
                nisn: "008ABC45",       // FORMAT SALAH (MENGANDUNG HURUF & HANYA 8 DIGIT)
                nik: "999",             // FORMAT SALAH (BUKAN 16 DIGIT)
                tempatLahir: "Bandung",
                tanggalLahir: "2030-01-01", // TANGGAL MASA DEPAN
                asalSekolah: "SMP Negeri 5 Bandung",
                jalur: "Zonasi",
                jarak: "750",
                nilaiRapor: "125.00",   // NILAI MELEBIHI 100
                nilaiPrestasi: "0",
                telepon: "12345",       // FORMAT NO HP SALAH (BUKAN 08/628, TERLALU PENDEK)
                namaOrtu: "Siti",
                pekerjaanOrtu: "Guru",
                alamat: "Jl."            // TERLALU PENDEK (< 8 KARAKTER)
            });
            handleFormSubmit(new Event("submit"));
            showToast("Diisi dengan data format salah (NISN, NIK, No HP, Tanggal Masa Depan, Nilai > 100).", "warning");
        });
    }

    if (btnValid) {
        btnValid.addEventListener("click", () => {
            const randomNum = Math.floor(1000 + Math.random() * 9000);
            fillTestData({
                nama: "Aulia Nurul Hasanah",
                jk: "Perempuan",
                nisn: `0089${randomNum}`,
                nik: `317101230408${randomNum}`,
                tempatLahir: "Jakarta",
                tanggalLahir: "2010-08-20",
                asalSekolah: "SMP Negeri 115 Jakarta",
                jalur: "Prestasi",
                jarak: "450",
                nilaiRapor: "92.75",
                nilaiPrestasi: "4.5",
                telepon: "081389012345",
                namaOrtu: "H. Abdullah Hasan",
                pekerjaanOrtu: "Aparatur Sipil Negara (ASN)",
                alamat: "Jl. Tebet Barat Dalam No. 18, RT 04 / RW 02, Jakarta Selatan"
            });
            clearFormValidationErrors();
            showToast("Diisi dengan data contoh yang 100% valid. Siap disimpan!", "success");
        });
    }

    // Attach real-time input event listeners for dynamic feedback
    const inputsToWatch = [
        "pageInputNama", "pageInputJk", "pageInputNisn", "pageInputNik",
        "pageInputTanggalLahir", "pageInputAsalSekolah", "pageInputJalur",
        "pageInputJarak", "pageInputNilaiRapor", "pageInputNilaiPrestasi",
        "pageInputTelepon", "pageInputNamaOrtu", "pageInputAlamat"
    ];

    inputsToWatch.forEach(id => {
        const input = document.getElementById(id);
        if (input) {
            input.addEventListener("input", () => validateSingleField(id));
            input.addEventListener("blur", () => validateSingleField(id));
            input.addEventListener("change", () => validateSingleField(id));
        }
    });

    if (form) {
        form.addEventListener("submit", handleFormSubmit);
    }
}

function openAddStudentFormPage() {
    currentEditingStudentId = null;
    resetStudentFormView();
    navigateTo("form");
    setTimeout(() => {
        const input = document.getElementById("pageInputNama");
        if (input) input.focus();
    }, 150);
}

function openEditStudentFormPage(id) {
    const student = window.ppdbStore.getPendaftarById(id);
    if (!student) return;

    currentEditingStudentId = id;
    loadStudentIntoForm(student);
    navigateTo("form");
    setTimeout(() => {
        const input = document.getElementById("pageInputNama");
        if (input) input.focus();
    }, 150);
}

function loadStudentIntoForm(studentOrId) {
    const student = typeof studentOrId === "string" ? window.ppdbStore.getPendaftarById(studentOrId) : studentOrId;
    if (!student) return;

    clearFormValidationErrors();

    const titleEl = document.getElementById("formSectionTitle");
    const subTitleEl = document.getElementById("formSectionSubtitle");
    const btnSubmit = document.getElementById("pageBtnSubmit");
    const editIdInput = document.getElementById("pageInputEditId");

    if (editIdInput) editIdInput.value = student.id;
    if (titleEl) titleEl.textContent = `Edit Data Calon Siswa - ${student.noDaftar}`;
    if (subTitleEl) subTitleEl.textContent = `Perbarui identitas, nilai, atau jalur seleksi calon siswa ${student.nama}.`;
    if (btnSubmit) btnSubmit.textContent = `💾 Simpan Perubahan Data`;

    // Fill fields
    setInputValue("pageInputNama", student.nama);
    setInputValue("pageInputJk", student.jenisKelamin);
    setInputValue("pageInputNisn", student.nisn);
    setInputValue("pageInputNik", student.nik || "");
    setInputValue("pageInputTempatLahir", student.tempatLahir || "");
    setInputValue("pageInputTanggalLahir", student.tanggalLahir || "");
    setInputValue("pageInputAsalSekolah", student.asalSekolah);
    setInputValue("pageInputJalur", student.jalur);
    setInputValue("pageInputJarak", student.jarakMeter);
    setInputValue("pageInputNilaiRapor", student.nilaiRapor);
    setInputValue("pageInputNilaiPrestasi", student.nilaiPrestasi || "");
    setInputValue("pageInputTelepon", student.telepon || "");
    setInputValue("pageInputNamaOrtu", student.namaOrtu || "");
    setInputValue("pageInputPekerjaanOrtu", student.pekerjaanOrtu || "");
    setInputValue("pageInputAlamat", student.alamat || "");

    const groupPrestasi = document.getElementById("pageGroupNilaiPrestasi");
    if (groupPrestasi) groupPrestasi.style.display = student.jalur === "Prestasi" ? "block" : "none";
}

function resetStudentFormView() {
    currentEditingStudentId = null;
    clearFormValidationErrors();

    const form = document.getElementById("pageStudentForm");
    if (form) form.reset();

    const editIdInput = document.getElementById("pageInputEditId");
    if (editIdInput) editIdInput.value = "";

    const titleEl = document.getElementById("formSectionTitle");
    const subTitleEl = document.getElementById("formSectionSubtitle");
    const btnSubmit = document.getElementById("pageBtnSubmit");

    if (titleEl) titleEl.textContent = "Form Input Data Calon Siswa";
    if (subTitleEl) subTitleEl.textContent = "Tambah data calon siswa baru atau perbarui data. Dilengkapi validasi ketat di sisi client menggunakan JavaScript (pemeriksaan kolom kosong, format NISN/NIK/HP, dan angka negatif).";
    if (btnSubmit) btnSubmit.textContent = "💾 Simpan Data Calon Siswa";

    const groupPrestasi = document.getElementById("pageGroupNilaiPrestasi");
    if (groupPrestasi) groupPrestasi.style.display = "none";
}

function fillTestData(data) {
    clearFormValidationErrors();
    setInputValue("pageInputNama", data.nama);
    setInputValue("pageInputJk", data.jk);
    setInputValue("pageInputNisn", data.nisn);
    setInputValue("pageInputNik", data.nik);
    setInputValue("pageInputTempatLahir", data.tempatLahir);
    setInputValue("pageInputTanggalLahir", data.tanggalLahir);
    setInputValue("pageInputAsalSekolah", data.asalSekolah);
    setInputValue("pageInputJalur", data.jalur);
    setInputValue("pageInputJarak", data.jarak);
    setInputValue("pageInputNilaiRapor", data.nilaiRapor);
    setInputValue("pageInputNilaiPrestasi", data.nilaiPrestasi);
    setInputValue("pageInputTelepon", data.telepon);
    setInputValue("pageInputNamaOrtu", data.namaOrtu);
    setInputValue("pageInputPekerjaanOrtu", data.pekerjaanOrtu);
    setInputValue("pageInputAlamat", data.alamat);

    const groupPrestasi = document.getElementById("pageGroupNilaiPrestasi");
    if (groupPrestasi) groupPrestasi.style.display = data.jalur === "Prestasi" ? "block" : "none";
}

function setInputValue(id, val) {
    const el = document.getElementById(id);
    if (el) el.value = val !== undefined && val !== null ? val : "";
}

function clearFormValidationErrors() {
    const summaryBox = document.getElementById("formViewErrorSummary");
    if (summaryBox) summaryBox.style.display = "none";

    document.querySelectorAll("#pageStudentForm .form-control").forEach(inp => {
        inp.classList.remove("is-invalid");
        inp.classList.remove("is-valid");
    });

    document.querySelectorAll("#pageStudentForm .form-error").forEach(err => {
        err.textContent = "";
        err.classList.remove("visible");
    });
}

function getFormDataFromPage() {
    return {
        nama: document.getElementById("pageInputNama")?.value || "",
        jk: document.getElementById("pageInputJk")?.value || "Laki-laki",
        nisn: document.getElementById("pageInputNisn")?.value || "",
        nik: document.getElementById("pageInputNik")?.value || "",
        tempatLahir: document.getElementById("pageInputTempatLahir")?.value || "",
        tanggalLahir: document.getElementById("pageInputTanggalLahir")?.value || "",
        asalSekolah: document.getElementById("pageInputAsalSekolah")?.value || "",
        jalur: document.getElementById("pageInputJalur")?.value || "Zonasi",
        jarakMeter: document.getElementById("pageInputJarak")?.value ?? "",
        nilaiRapor: document.getElementById("pageInputNilaiRapor")?.value ?? "",
        nilaiPrestasi: document.getElementById("pageInputNilaiPrestasi")?.value ?? "",
        telepon: document.getElementById("pageInputTelepon")?.value || "",
        namaOrtu: document.getElementById("pageInputNamaOrtu")?.value || "",
        pekerjaanOrtu: document.getElementById("pageInputPekerjaanOrtu")?.value || "",
        alamat: document.getElementById("pageInputAlamat")?.value || ""
    };
}

function validateAllFields(data) {
    const errors = {};
    const errorList = [];

    // 1. Validasi Kolom Kosong & Format Nama
    const namaTrim = data.nama.trim();
    if (!namaTrim) {
        errors.pageInputNama = "Kolom kosong! Nama lengkap calon siswa wajib diisi.";
        errorList.push("Nama Lengkap: Kolom tidak boleh kosong.");
    } else if (namaTrim.length < 3) {
        errors.pageInputNama = "Nama terlalu singkat (minimal 3 karakter)!";
        errorList.push("Nama Lengkap: Terlalu singkat (minimal 3 karakter).");
    } else if (!/^[a-zA-Z\s\.,'’-]+$/.test(namaTrim)) {
        errors.pageInputNama = "Format nama salah! Hanya boleh berisi huruf, spasi, titik, atau koma.";
        errorList.push("Nama Lengkap: Format salah (tidak boleh mengandung angka atau simbol).");
    }

    // 2. Validasi Kolom Kosong & Format NISN (Wajib 10 Digit Angka)
    const nisnTrim = data.nisn.trim();
    if (!nisnTrim) {
        errors.pageInputNisn = "Kolom kosong! NISN wajib diisi.";
        errorList.push("NISN: Kolom tidak boleh kosong.");
    } else if (!/^\d+$/.test(nisnTrim)) {
        errors.pageInputNisn = "Format NISN salah! Harus berupa angka (numerik), tidak boleh mengandung huruf.";
        errorList.push("NISN: Format salah (harus seluruhnya angka).");
    } else if (nisnTrim.length !== 10) {
        errors.pageInputNisn = `Format NISN salah! Harus tepat 10 digit angka (saat ini ${nisnTrim.length} digit). Contoh: 0081234567.`;
        errorList.push(`NISN: Harus tepat 10 digit (saat ini ${nisnTrim.length} digit).`);
    }

    // 3. Validasi NIK (Jika diisi harus 16 digit)
    const nikTrim = data.nik.trim();
    if (nikTrim) {
        if (!/^\d+$/.test(nikTrim)) {
            errors.pageInputNik = "Format NIK salah! Harus berupa 16 digit angka numerik.";
            errorList.push("NIK: Format salah (harus seluruhnya angka).");
        } else if (nikTrim.length !== 16) {
            errors.pageInputNik = `Format NIK salah! NIK harus tepat 16 digit angka (saat ini ${nikTrim.length} digit).`;
            errorList.push(`NIK: Harus tepat 16 digit (saat ini ${nikTrim.length} digit).`);
        }
    }

    // 4. Validasi Format Tanggal Lahir (tidak boleh di masa depan)
    if (data.tanggalLahir) {
        const birthDate = new Date(data.tanggalLahir);
        const today = new Date();
        if (birthDate > today) {
            errors.pageInputTanggalLahir = "Format tanggal salah! Tanggal lahir tidak boleh di masa depan.";
            errorList.push("Tanggal Lahir: Format salah (tidak boleh di masa depan).");
        }
    }

    // 5. Validasi Kolom Kosong Asal Sekolah
    const asalTrim = data.asalSekolah.trim();
    if (!asalTrim) {
        errors.pageInputAsalSekolah = "Kolom kosong! Asal sekolah SMP/MTs wajib diisi.";
        errorList.push("Asal Sekolah: Kolom tidak boleh kosong.");
    }

    // 6. Validasi Jarak ke Sekolah (Angka Negatif & Kolom Kosong)
    if (data.jarakMeter === "" || data.jarakMeter === null || isNaN(data.jarakMeter)) {
        errors.pageInputJarak = "Kolom kosong! Jarak rumah ke sekolah wajib diisi.";
        errorList.push("Jarak Rumah ke Sekolah: Kolom tidak boleh kosong.");
    } else {
        const dist = parseFloat(data.jarakMeter);
        if (dist < 0) {
            errors.pageInputJarak = `Angka negatif terdeteksi (${dist} meter)! Jarak tidak boleh bernilai negatif (< 0).`;
            errorList.push(`Jarak Rumah ke Sekolah: Angka negatif terdeteksi (${dist} meter). Harus bernilai positif!`);
        } else if (dist === 0) {
            errors.pageInputJarak = "Jarak domisili ke sekolah harus lebih besar dari 0 meter!";
            errorList.push("Jarak Rumah ke Sekolah: Tidak boleh bernilai 0 meter.");
        } else if (dist > 100000) {
            errors.pageInputJarak = "Jarak melebihi 100 km (100.000 meter). Periksa kembali satuan meter.";
            errorList.push("Jarak Rumah ke Sekolah: Melebihi batas wajar (> 100 km).");
        }
    }

    // 7. Validasi Nilai Rapor (Angka Negatif, Range 0 - 100, Kolom Kosong)
    if (data.nilaiRapor === "" || data.nilaiRapor === null || isNaN(data.nilaiRapor)) {
        errors.pageInputNilaiRapor = "Kolom kosong! Nilai rata-rata rapor wajib diisi.";
        errorList.push("Nilai Rapor: Kolom tidak boleh kosong.");
    } else {
        const rapor = parseFloat(data.nilaiRapor);
        if (rapor < 0) {
            errors.pageInputNilaiRapor = `Angka negatif terdeteksi (${rapor})! Nilai rapor tidak boleh bernilai negatif (< 0).`;
            errorList.push(`Nilai Rapor: Angka negatif terdeteksi (${rapor}). Rentang nilai valid: 0.00 - 100.00!`);
        } else if (rapor > 100) {
            errors.pageInputNilaiRapor = `Angka tidak valid (${rapor})! Nilai rapor tidak boleh lebih dari 100.00.`;
            errorList.push(`Nilai Rapor: Melebihi 100.00 (${rapor}). Rentang nilai valid: 0.00 - 100.00!`);
        }
    }

    // 8. Validasi Nilai Prestasi (Angka Negatif & Range 0 - 10)
    if (data.jalur === "Prestasi" && data.nilaiPrestasi !== "" && data.nilaiPrestasi !== null && !isNaN(data.nilaiPrestasi)) {
        const pres = parseFloat(data.nilaiPrestasi);
        if (pres < 0) {
            errors.pageInputNilaiPrestasi = `Angka negatif terdeteksi (${pres})! Bobot nilai prestasi tidak boleh bernilai negatif (< 0).`;
            errorList.push(`Bobot Nilai Prestasi: Angka negatif terdeteksi (${pres}). Rentang valid: 0.0 - 10.0!`);
        } else if (pres > 10) {
            errors.pageInputNilaiPrestasi = `Angka tidak valid (${pres})! Bobot prestasi maksimal 10.0.`;
            errorList.push(`Bobot Nilai Prestasi: Melebihi batas maksimal 10.0 (${pres}).`);
        }
    }

    // 9. Validasi Kolom Kosong & Format Nomor Telepon/WA
    const telpTrim = data.telepon.trim();
    if (!telpTrim) {
        errors.pageInputTelepon = "Kolom kosong! Nomor WhatsApp/HP wajib diisi.";
        errorList.push("Nomor WhatsApp/HP: Kolom tidak boleh kosong.");
    } else {
        const cleanPhone = telpTrim.replace(/[\s-]/g, "");
        if (!/^(08|\+?628)\d{8,12}$/.test(cleanPhone)) {
            errors.pageInputTelepon = "Format nomor HP salah! Harus diawali 08 atau 628 dan terdiri dari 10-14 digit angka (contoh: 081234567890).";
            errorList.push("Nomor WhatsApp/HP: Format salah (harus diawali 08/628 dan 10-14 digit angka).");
        }
    }

    // 10. Validasi Kolom Kosong Nama Orang Tua
    const ortuTrim = data.namaOrtu.trim();
    if (!ortuTrim) {
        errors.pageInputNamaOrtu = "Kolom kosong! Nama orang tua / wali wajib diisi.";
        errorList.push("Nama Orang Tua/Wali: Kolom tidak boleh kosong.");
    }

    // 11. Validasi Kolom Kosong & Panjang Alamat
    const alamatTrim = data.alamat.trim();
    if (!alamatTrim) {
        errors.pageInputAlamat = "Kolom kosong! Alamat domisili sesuai KK wajib diisi.";
        errorList.push("Alamat Domisili Sesuai KK: Kolom tidak boleh kosong.");
    } else if (alamatTrim.length < 8) {
        errors.pageInputAlamat = "Alamat terlalu singkat (minimal 8 karakter)! Sertakan nama jalan/RT/RW/Kelurahan.";
        errorList.push("Alamat Domisili Sesuai KK: Terlalu singkat (minimal 8 karakter).");
    }

    return {
        isValid: Object.keys(errors).length === 0,
        errors,
        errorList
    };
}

function validateSingleField(inputId) {
    const data = getFormDataFromPage();
    const result = validateAllFields(data);
    const inputEl = document.getElementById(inputId);
    const errEl = document.getElementById(`err-${inputId}`);

    if (!inputEl) return;

    if (result.errors[inputId]) {
        inputEl.classList.add("is-invalid");
        inputEl.classList.remove("is-valid");
        if (errEl) {
            errEl.textContent = result.errors[inputId];
            errEl.classList.add("visible");
        }
    } else {
        inputEl.classList.remove("is-invalid");
        if (inputEl.value && String(inputEl.value).trim() !== "") {
            inputEl.classList.add("is-valid");
        } else {
            inputEl.classList.remove("is-valid");
        }
        if (errEl) {
            errEl.textContent = "";
            errEl.classList.remove("visible");
        }
    }
}

function handleFormSubmit(e) {
    if (e && e.preventDefault) e.preventDefault();

    const data = getFormDataFromPage();
    const result = validateAllFields(data);

    const summaryBox = document.getElementById("formViewErrorSummary");
    const countEl = document.getElementById("formViewErrorCount");
    const listEl = document.getElementById("formViewErrorList");

    if (!result.isValid) {
        // Show error summary box
        if (summaryBox && countEl && listEl) {
            countEl.textContent = `Terdapat ${result.errorList.length} kesalahan validasi form yang wajib diperbaiki:`;
            listEl.innerHTML = result.errorList.map(msg => `<li>${escapeHtml(msg)}</li>`).join("");
            summaryBox.style.display = "block";
        }

        // Highlight all invalid fields
        const allInputIds = [
            "pageInputNama", "pageInputJk", "pageInputNisn", "pageInputNik",
            "pageInputTanggalLahir", "pageInputAsalSekolah", "pageInputJalur",
            "pageInputJarak", "pageInputNilaiRapor", "pageInputNilaiPrestasi",
            "pageInputTelepon", "pageInputNamaOrtu", "pageInputAlamat"
        ];

        let firstInvalidInput = null;

        allInputIds.forEach(id => {
            const inputEl = document.getElementById(id);
            const errEl = document.getElementById(`err-${id}`);
            if (inputEl) {
                if (result.errors[id]) {
                    inputEl.classList.add("is-invalid");
                    inputEl.classList.remove("is-valid");
                    if (errEl) {
                        errEl.textContent = result.errors[id];
                        errEl.classList.add("visible");
                    }
                    if (!firstInvalidInput) firstInvalidInput = inputEl;
                } else {
                    inputEl.classList.remove("is-invalid");
                    if (inputEl.value && String(inputEl.value).trim()) inputEl.classList.add("is-valid");
                    if (errEl) {
                        errEl.textContent = "";
                        errEl.classList.remove("visible");
                    }
                }
            }
        });

        // Focus & scroll to first error
        if (firstInvalidInput) {
            firstInvalidInput.focus();
            const topOffset = firstInvalidInput.getBoundingClientRect().top + window.pageYOffset - 120;
            window.scrollTo({ top: Math.max(0, topOffset), behavior: "smooth" });
        }

        showToast(`Gagal menyimpan: Ditemukan ${result.errorList.length} kesalahan validasi pada form.`, "error");
        return false;
    }

    // Form is 100% VALID!
    clearFormValidationErrors();

    const editId = document.getElementById("pageInputEditId")?.value || null;

    const studentPayload = {
        nama: data.nama.trim(),
        jenisKelamin: data.jk,
        nisn: data.nisn.trim(),
        nik: data.nik.trim(),
        tempatLahir: data.tempatLahir.trim(),
        tanggalLahir: data.tanggalLahir,
        asalSekolah: data.asalSekolah.trim(),
        jalur: data.jalur,
        jarakMeter: parseInt(data.jarakMeter) || 500,
        nilaiRapor: parseFloat(data.nilaiRapor) || 0,
        nilaiPrestasi: data.jalur === "Prestasi" ? (parseFloat(data.nilaiPrestasi) || 0) : 0,
        telepon: data.telepon.trim(),
        namaOrtu: data.namaOrtu.trim(),
        pekerjaanOrtu: data.pekerjaanOrtu.trim(),
        alamat: data.alamat.trim()
    };

    if (editId) {
        window.ppdbStore.updatePendaftar(editId, studentPayload);
        showToast(`Data calon siswa "${studentPayload.nama}" berhasil diperbarui!`, "success");
    } else {
        const added = window.ppdbStore.addPendaftar(studentPayload);
        showToast(`Calon siswa baru "${added.nama}" berhasil ditambahkan (No: ${added.noDaftar})!`, "success");
    }

    resetStudentFormView();
    navigateTo("pendaftar");
    return true;
}

// --- Verifikasi View ---

let currentVerifFilter = "Menunggu";

function setupVerifikasiView() {
    const tabs = document.querySelectorAll(".verif-filter-tab");
    tabs.forEach(tab => {
        tab.addEventListener("click", () => {
            tabs.forEach(t => t.classList.remove("active"));
            tab.classList.add("active");
            currentVerifFilter = tab.getAttribute("data-filter");
            renderVerifikasiList();
        });
    });
}

function renderVerifikasiList() {
    const all = window.ppdbStore.getAllPendaftar();
    const filtered = all.filter(p => currentVerifFilter === "Semua" ? true : p.statusVerifikasi === currentVerifFilter);

    const tbody = document.getElementById("verifikasiTableBody");
    const countEl = document.getElementById("verifikasiCount");

    if (countEl) countEl.textContent = `${filtered.length} Calon Siswa (${currentVerifFilter})`;

    if (!tbody) return;

    if (filtered.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" style="text-align: center; color: var(--text-muted); padding: 36px;">Tidak ada data pendaftar dalam kategori verifikasi '${currentVerifFilter}'.</td></tr>`;
        return;
    }

    tbody.innerHTML = filtered.map((p, idx) => {
        return `
            <tr>
                <td style="font-weight: 600; color: var(--text-subtle);">${idx + 1}</td>
                <td>
                    <div style="font-weight: 700; color: #fff;">${escapeHtml(p.nama)}</div>
                    <div style="font-size: 11px; color: var(--text-muted);">NISN: ${p.nisn} • Tgl: ${p.tanggalDaftar}</div>
                </td>
                <td><span class="badge badge-${p.jalur.toLowerCase()}">${p.jalur}</span></td>
                <td>
                    <div style="font-size: 12px; color: var(--text-main); font-weight: 600;">${escapeHtml(p.asalSekolah)}</div>
                    <div style="font-size: 11px; color: var(--text-subtle);">Jarak: ${p.jarakMeter} meter</div>
                </td>
                <td>${getStatusBadge(p.statusVerifikasi)}</td>
                <td style="max-width: 240px; font-size: 12px; color: var(--text-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                    ${escapeHtml(p.catatanVerifikasi || "-")}
                </td>
                <td>
                    <button class="btn btn-primary btn-sm" onclick="openVerifikasiModal('${p.id}')">
                        <svg fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
                        Periksa Berkas
                    </button>
                </td>
            </tr>
        `;
    }).join("");
}

function openVerifikasiModal(studentId) {
    const student = window.ppdbStore.getPendaftarById(studentId);
    if (!student) return;

    selectedStudentForVerify = student;

    document.getElementById("verifCandidateName").textContent = student.nama;
    document.getElementById("verifCandidateMeta").textContent = `No. Daftar: ${student.noDaftar} | NISN: ${student.nisn} | Asal: ${student.asalSekolah}`;
    document.getElementById("verifCandidateJalur").textContent = student.jalur;
    document.getElementById("verifCandidateJalur").className = `badge badge-${student.jalur.toLowerCase()}`;
    document.getElementById("verifCandidateSkor").textContent = student.skorAkhir.toFixed(2);
    document.getElementById("verifCandidateJarak").textContent = `${student.jarakMeter} meter`;

    // Checklist checkboxes
    const berkas = student.berkas || {};
    document.getElementById("checkKK").checked = Boolean(berkas.kartuKeluarga?.verified);
    document.getElementById("checkAkta").checked = Boolean(berkas.aktaKelahiran?.verified);
    document.getElementById("checkSKL").checked = Boolean(berkas.ijazahSkl?.verified);
    document.getElementById("checkKTP").checked = Boolean(berkas.kartuIdentitas?.verified);
    
    const checkPrestasi = document.getElementById("checkPrestasi");
    if (checkPrestasi) {
        checkPrestasi.checked = Boolean(berkas.sertifikatPrestasi?.verified);
        document.getElementById("groupCheckPrestasi").style.display = student.jalur === "Prestasi" ? "flex" : "none";
    }

    document.getElementById("verifCatatanInput").value = student.catatanVerifikasi || "";

    openModal("modalVerifikasi");
}

function handleVerifikasiSubmit(isApproved) {
    if (!selectedStudentForVerify) return;

    const catatan = document.getElementById("verifCatatanInput").value.trim();
    const berkasChecklist = {
        kartuKeluarga: document.getElementById("checkKK").checked,
        aktaKelahiran: document.getElementById("checkAkta").checked,
        ijazahSkl: document.getElementById("checkSKL").checked,
        kartuIdentitas: document.getElementById("checkKTP").checked,
        sertifikatPrestasi: document.getElementById("checkPrestasi") ? document.getElementById("checkPrestasi").checked : false
    };

    const newStatus = isApproved ? "Terverifikasi" : "Ditolak";
    window.ppdbStore.verifyPendaftar(selectedStudentForVerify.id, newStatus, catatan, berkasChecklist);

    closeModal("modalVerifikasi");
    showToast(`Status verifikasi calon siswa ${selectedStudentForVerify.nama} berhasil diubah ke: ${newStatus}`, isApproved ? "success" : "warning");
    renderVerifikasiList();
}

// --- Seleksi & Ranking View ---

let currentSeleksiJalur = "Semua";

function setupSeleksiView() {
    const tabs = document.querySelectorAll(".seleksi-tab");
    tabs.forEach(tab => {
        tab.addEventListener("click", () => {
            tabs.forEach(t => t.classList.remove("active"));
            tab.classList.add("active");
            currentSeleksiJalur = tab.getAttribute("data-jalur");
            renderSeleksiTable();
        });
    });

    const btnRunSelection = document.getElementById("btnRunAutoSelection");
    if (btnRunSelection) {
        btnRunSelection.addEventListener("click", () => {
            window.ppdbStore.runSelectionCalculation();
            renderSeleksiTable();
            showToast("Perhitungan seleksi otomatis berdasarkan kuota selesai.", "success");
        });
    }
}

function renderSeleksiTable() {
    const all = window.ppdbStore.getAllPendaftar();
    const quotas = window.ppdbStore.getQuotas();
    const tbody = document.getElementById("seleksiTableBody");

    if (!tbody) return;

    let list = [...all];

    if (currentSeleksiJalur !== "Semua") {
        list = list.filter(p => p.jalur === currentSeleksiJalur);
    }

    // Urutkan berdasarkan perangkingan:
    list.sort((a, b) => {
        // Prioritas Terverifikasi
        if (a.statusVerifikasi !== b.statusVerifikasi) {
            if (a.statusVerifikasi === "Terverifikasi") return -1;
            if (b.statusVerifikasi === "Terverifikasi") return 1;
        }
        if (a.jalur === "Zonasi" && b.jalur === "Zonasi") {
            if (a.jarakMeter !== b.jarakMeter) return a.jarakMeter - b.jarakMeter;
        }
        return b.skorAkhir - a.skorAkhir;
    });

    if (list.length === 0) {
        tbody.innerHTML = `<tr><td colspan="8" style="text-align: center; color: var(--text-muted); padding: 36px;">Belum ada pendaftar di jalur ini.</td></tr>`;
        return;
    }

    const currentQuota = currentSeleksiJalur === "Zonasi" ? quotas.zonasi :
                         currentSeleksiJalur === "Prestasi" ? quotas.prestasi :
                         currentSeleksiJalur === "Afirmasi" ? quotas.afirmasi :
                         currentSeleksiJalur === "Perpindahan" ? quotas.perpindahan : quotas.total;

    tbody.innerHTML = list.map((p, index) => {
        const rank = index + 1;
        const isCutoff = currentSeleksiJalur !== "Semua" && rank === currentQuota;
        
        let rowStyle = "";
        if (p.statusSeleksi === "Diterima") {
            rowStyle = "background: rgba(16, 185, 129, 0.05);";
        }

        return `
            <tr style="${rowStyle}">
                <td>
                    <div style="width: 28px; height: 28px; border-radius: 50%; background: ${rank <= 3 ? '#f59e0b' : 'rgba(255,255,255,0.08)'}; color: ${rank <= 3 ? '#000' : '#fff'}; display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 12px;">
                        ${rank}
                    </div>
                </td>
                <td>
                    <div style="font-weight: 700; color: #fff;">${escapeHtml(p.nama)}</div>
                    <div style="font-size: 11px; color: var(--text-muted);">NISN: ${p.nisn} • ${escapeHtml(p.asalSekolah)}</div>
                </td>
                <td><span class="badge badge-${p.jalur.toLowerCase()}">${p.jalur}</span></td>
                <td><span style="font-size: 12px; color: var(--text-muted);">${p.jarakMeter} m</span></td>
                <td><span style="font-weight: 700; color: #60a5fa;">${p.skorAkhir.toFixed(2)}</span></td>
                <td>${getStatusBadge(p.statusVerifikasi)}</td>
                <td>${getSeleksiBadge(p.statusSeleksi)}</td>
                <td>
                    <button class="btn btn-glass btn-sm" onclick="printCertificate('${p.id}')">
                        <svg fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z"/></svg>
                        Surat SKL
                    </button>
                </td>
            </tr>
            ${isCutoff ? `
                <tr style="background: rgba(245, 158, 11, 0.15); border-top: 2px dashed #f59e0b; border-bottom: 2px dashed #f59e0b;">
                    <td colspan="8" style="text-align: center; color: #fbbf24; font-weight: 700; font-size: 12px; padding: 8px;">
                        ─── BATAS KUOTA DAYA TAMPUNG JALUR ${currentSeleksiJalur.toUpperCase()} (${currentQuota} SISWA) ───
                    </td>
                </tr>
            ` : ''}
        `;
    }).join("");
}

// --- Pengumuman View ---

function setupPengumumanView() {
    const searchInput = document.getElementById("pengumumanSearchInput");
    if (searchInput) {
        searchInput.addEventListener("input", () => {
            renderPengumumanList();
        });
    }
}

function renderPengumumanList() {
    const all = window.ppdbStore.getAllPendaftar();
    const query = (document.getElementById("pengumumanSearchInput")?.value || "").toLowerCase().trim();
    const tbody = document.getElementById("pengumumanTableBody");

    if (!tbody) return;

    let filtered = all.filter(p => {
        if (!query) return true;
        return p.nama.toLowerCase().includes(query) || p.nisn.includes(query) || p.noDaftar.toLowerCase().includes(query);
    });

    if (filtered.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" style="text-align: center; color: var(--text-muted); padding: 36px;">Data pendaftar tidak ditemukan dalam pengumuman.</td></tr>`;
        return;
    }

    tbody.innerHTML = filtered.map((p, idx) => {
        return `
            <tr>
                <td style="font-weight: 600; color: var(--text-subtle);">${idx + 1}</td>
                <td style="font-family: monospace; font-size: 12px; color: #93c5fd;">${p.noDaftar}</td>
                <td>
                    <div style="font-weight: 700; color: #fff;">${escapeHtml(p.nama)}</div>
                    <div style="font-size: 11px; color: var(--text-muted);">NISN: ${p.nisn}</div>
                </td>
                <td style="color: var(--text-muted); font-size: 12px;">${escapeHtml(p.asalSekolah)}</td>
                <td><span class="badge badge-${p.jalur.toLowerCase()}">${p.jalur}</span></td>
                <td>${getSeleksiBadge(p.statusSeleksi)}</td>
                <td>
                    <button class="btn btn-primary btn-sm" onclick="printCertificate('${p.id}')">
                        <svg fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z"/></svg>
                        Cetak Bukti Lulus
                    </button>
                </td>
            </tr>
        `;
    }).join("");
}

function printCertificate(studentId) {
    const student = window.ppdbStore.getPendaftarById(studentId);
    const settings = window.ppdbStore.getSettings();
    if (!student) return;

    const certContainer = document.getElementById("certificateRenderContainer");
    if (!certContainer) return;

    const isLulus = student.statusSeleksi === "Diterima";
    const decisionText = isLulus ? "DINYATAKAN DITERIMA" : (student.statusSeleksi === "Cadangan" ? "DINYATAKAN SEBAGAI CADANGAN" : "DINYATAKAN TIDAK DITERIMA");
    const decisionClass = isLulus ? "lulus" : (student.statusSeleksi === "Cadangan" ? "cadangan" : "ditolak");

    certContainer.innerHTML = `
        <div class="certificate-card" id="printableCertificate">
            <div class="cert-header">
                <div style="width: 75px; height: 75px; border-radius: 50%; background: #2563eb; display: flex; align-items: center; justify-content: center; color: #fff; font-size: 28px; font-weight: 800;">
                    🏛️
                </div>
                <div class="cert-header-text">
                    <h4>PEMERINTAH PROVINSI DAERAH KHUSUS IBUKOTA JAKARTA</h4>
                    <h4>DINAS PENDIDIKAN DAN KEBUDAYAAN</h4>
                    <h2>${settings.namaSekolah}</h2>
                    <p>${settings.alamat} • Telp: ${settings.telepon} • Website: ${settings.website}</p>
                </div>
            </div>

            <div class="cert-title-section">
                <h3>SURAT KETERANGAN KELULUSAN SELEKSI PPDB</h3>
                <span>Nomor: 421.3 / PPDB-SMAN01 / ${new Date().getFullYear()}</span>
            </div>

            <p style="font-size: 13px; line-height: 1.6; margin-bottom: 16px;">
                Berdasarkan hasil rapat pleno Panitia Penerimaan Peserta Didik Baru (PPDB) ${settings.namaSekolah} Tahun Ajaran ${settings.tahunAjaran}, menerangkan bahwa:
            </p>

            <table class="cert-table">
                <tr><td>Nomor Pendaftaran</td><td>: <strong>${student.noDaftar}</strong></td></tr>
                <tr><td>Nama Lengkap</td><td>: <strong>${escapeHtml(student.nama)}</strong></td></tr>
                <tr><td>NISN / NIK</td><td>: ${student.nisn} / ${student.nik || '-'}</td></tr>
                <tr><td>Tempat, Tanggal Lahir</td><td>: ${student.tempatLahir}, ${student.tanggalLahir}</td></tr>
                <tr><td>Asal Sekolah</td><td>: ${escapeHtml(student.asalSekolah)}</td></tr>
                <tr><td>Jalur Pendaftaran</td><td>: <strong>${student.jalur}</strong></td></tr>
                <tr><td>Skor / Nilai Seleksi</td><td>: <strong>${student.skorAkhir.toFixed(2)}</strong></td></tr>
            </table>

            <div class="cert-decision-box ${decisionClass}">
                <div style="font-size: 13px; font-weight: 600; text-transform: uppercase;">HASIL SELEKSI AKHIR:</div>
                <h2>${decisionText}</h2>
                <div style="font-size: 12px; margin-top: 4px;">PADA ${settings.namaSekolah} TAHUN AJARAN ${settings.tahunAjaran}</div>
            </div>

            <p style="font-size: 12px; color: #475569; line-height: 1.5; margin-bottom: 24px;">
                * Bagi calon peserta didik yang Diterima, wajib melakukan lapor diri dan daftar ulang secara daring/luring sesuai jadwal yang telah ditentukan. Apabila tidak melapor sampai batas waktu, maka hak penerimaan dianggap gugur.
            </p>

            <div class="cert-signatures">
                <div class="cert-sign-col">
                    <p>Mengetahui,<br>Orang Tua / Wali Siswa</p>
                    <div class="sign-space"></div>
                    <p style="font-weight: 700; text-decoration: underline;">( ${escapeHtml(student.namaOrtu || "....................................")} )</p>
                </div>
                <div class="cert-sign-col">
                    <p>Jakarta, ${new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}<br>Kepala Sekolah,</p>
                    <div class="sign-space" style="position: relative;">
                        <span style="color: #cbd5e1; font-size: 40px; opacity: 0.3; transform: rotate(-15deg); font-weight: 800;">STEMPEL SAH</span>
                    </div>
                    <p style="font-weight: 700; text-decoration: underline;">${settings.kepalaSekolah}</p>
                    <p style="font-size: 11px;">NIP. ${settings.nipKepalaSekolah}</p>
                </div>
            </div>
        </div>
    `;

    openModal("modalCetakCert");
}

function triggerBrowserPrint() {
    window.print();
}

// --- Laporan View ---

function setupLaporanView() {
    const btnPrintLaporan = document.getElementById("btnPrintLaporan");
    const btnCSVLaporan = document.getElementById("btnCSVLaporan");

    if (btnPrintLaporan) {
        btnPrintLaporan.addEventListener("click", () => {
            window.print();
        });
    }

    if (btnCSVLaporan) {
        btnCSVLaporan.addEventListener("click", () => {
            window.ppdbStore.exportCSV();
        });
    }
}

function renderLaporanStats() {
    const stats = window.ppdbStore.getStats();
    const quotas = window.ppdbStore.getQuotas();
    const all = window.ppdbStore.getAllPendaftar();

    const tbody = document.getElementById("laporanRekapTableBody");
    if (!tbody) return;

    const jalurs = ["Zonasi", "Prestasi", "Afirmasi", "Perpindahan"];
    const kuotaMap = {
        Zonasi: quotas.zonasi,
        Prestasi: quotas.prestasi,
        Afirmasi: quotas.afirmasi,
        Perpindahan: quotas.perpindahan
    };

    let totalPendaftarAll = 0;
    let totalVerifAll = 0;
    let totalDiterimaAll = 0;
    let totalCadanganAll = 0;

    const rows = jalurs.map(j => {
        const jList = all.filter(p => p.jalur === j);
        const pendaftar = jList.length;
        const verif = jList.filter(p => p.statusVerifikasi === "Terverifikasi").length;
        const diterima = jList.filter(p => p.statusSeleksi === "Diterima").length;
        const cadangan = jList.filter(p => p.statusSeleksi === "Cadangan").length;
        const kuota = kuotaMap[j] || 0;

        totalPendaftarAll += pendaftar;
        totalVerifAll += verif;
        totalDiterimaAll += diterima;
        totalCadanganAll += cadangan;

        return `
            <tr>
                <td style="font-weight: 700; color: #fff;">Jalur ${j}</td>
                <td style="font-weight: 600; color: #93c5fd;">${kuota}</td>
                <td>${pendaftar}</td>
                <td><span style="color: #34d399; font-weight: 600;">${verif}</span></td>
                <td><span style="color: #c4b5fd; font-weight: 700;">${diterima}</span></td>
                <td><span style="color: #67e8f9;">${cadangan}</span></td>
                <td>${pendaftar > 0 ? ((diterima / pendaftar) * 100).toFixed(1) : 0}%</td>
            </tr>
        `;
    });

    // Baris Total
    rows.push(`
        <tr style="background: rgba(255, 255, 255, 0.06); font-weight: 800; border-top: 2px solid var(--glass-border);">
            <td>TOTAL KESELURUHAN</td>
            <td style="color: #93c5fd;">${quotas.total}</td>
            <td>${totalPendaftarAll}</td>
            <td style="color: #34d399;">${totalVerifAll}</td>
            <td style="color: #c4b5fd;">${totalDiterimaAll}</td>
            <td style="color: #67e8f9;">${totalCadanganAll}</td>
            <td>${totalPendaftarAll > 0 ? ((totalDiterimaAll / totalPendaftarAll) * 100).toFixed(1) : 0}%</td>
        </tr>
    `);

    tbody.innerHTML = rows.join("");

    // Update Kartu Ringkasan Statistik Laporan
    const elLaporanTotal = document.getElementById("laporanTotalPendaftar");
    const elLaporanKuota = document.getElementById("laporanTotalKuota");
    const elLaporanDiterima = document.getElementById("laporanTotalDiterima");
    const elLaporanCadangan = document.getElementById("laporanTotalCadangan");
    const elLaporanDiterimaCount = document.getElementById("laporanDiterimaCount");

    if (elLaporanTotal) elLaporanTotal.textContent = totalPendaftarAll;
    if (elLaporanKuota) elLaporanKuota.textContent = quotas.total;
    if (elLaporanDiterima) elLaporanDiterima.textContent = totalDiterimaAll;
    if (elLaporanCadangan) elLaporanCadangan.textContent = totalCadanganAll;
    if (elLaporanDiterimaCount) elLaporanDiterimaCount.textContent = `${totalDiterimaAll} Calon Siswa Diterima`;

    // Render Tabel Calon Siswa Diterima
    const diterimaTbody = document.getElementById("laporanDiterimaTableBody");
    if (diterimaTbody) {
        const diterimaList = all.filter(p => p.statusSeleksi === "Diterima");
        if (diterimaList.length === 0) {
            diterimaTbody.innerHTML = `<tr><td colspan="8" style="text-align: center; color: var(--text-muted); padding: 24px;">Belum ada calon siswa dengan status Diterima. Silakan jalankan kalkulasi seleksi otomatis di menu Seleksi.</td></tr>`;
        } else {
            diterimaTbody.innerHTML = diterimaList.map((p, idx) => `
                <tr>
                    <td style="font-weight: 600; color: var(--text-subtle);">${idx + 1}</td>
                    <td style="font-family: monospace; font-size: 12px; color: #93c5fd;">${p.noDaftar}</td>
                    <td style="font-weight: 700; color: #fff;">${escapeHtml(p.nama)}</td>
                    <td style="font-size: 12px; color: var(--text-muted);">${p.nisn}</td>
                    <td style="font-size: 12px; color: var(--text-muted);">${escapeHtml(p.asalSekolah)}</td>
                    <td><span class="badge badge-${p.jalur.toLowerCase()}">${p.jalur}</span></td>
                    <td style="font-weight: 700; color: #60a5fa;">${p.skorAkhir.toFixed(2)}</td>
                    <td>${getSeleksiBadge(p.statusSeleksi)}</td>
                </tr>
            `).join("");
        }
    }

    // Set Tanggal Resmi Cetak Laporan Hari Ini
    const now = new Date();
    const todayStr = now.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
    document.querySelectorAll(".print-date-today").forEach(el => el.textContent = todayStr);
}

// --- Pengaturan View ---

function setupPengaturanView() {
    const formSettings = document.getElementById("formSettings");
    const formQuotas = document.getElementById("formQuotas");
    const btnBackupJSON = document.getElementById("btnBackupJSON");
    const inputRestoreJSON = document.getElementById("inputRestoreJSON");
    const btnResetDefault = document.getElementById("btnResetDefault");

    if (formSettings) {
        formSettings.addEventListener("submit", (e) => {
            e.preventDefault();
            const current = window.ppdbStore.getSettings();
            const updated = {
                ...current,
                namaSekolah: document.getElementById("setNamaSekolah").value,
                npsn: document.getElementById("setNpsn").value,
                alamat: document.getElementById("setAlamat").value,
                telepon: document.getElementById("setTelepon").value,
                email: document.getElementById("setEmail").value,
                kepalaSekolah: document.getElementById("setKepsek").value,
                nipKepalaSekolah: document.getElementById("setNipKepsek").value
            };
            window.ppdbStore.saveSettings(updated);
            showToast("Informasi profil sekolah berhasil diperbarui.", "success");
        });
    }

    if (formQuotas) {
        formQuotas.addEventListener("submit", (e) => {
            e.preventDefault();
            const zonasi = parseInt(document.getElementById("setQuotaZonasi").value) || 0;
            const prestasi = parseInt(document.getElementById("setQuotaPrestasi").value) || 0;
            const afirmasi = parseInt(document.getElementById("setQuotaAfirmasi").value) || 0;
            const perpindahan = parseInt(document.getElementById("setQuotaMutasi").value) || 0;
            const total = zonasi + prestasi + afirmasi + perpindahan;

            window.ppdbStore.saveQuotas({ total, zonasi, prestasi, afirmasi, perpindahan });
            showToast(`Kuota berhasil diperbarui. Total daya tampung: ${total} siswa.`, "success");
        });
    }

    if (btnBackupJSON) {
        btnBackupJSON.addEventListener("click", () => {
            window.ppdbStore.backupJSON();
            showToast("Cadangan database JSON berhasil disimpan ke komputer.", "success");
        });
    }

    if (inputRestoreJSON) {
        inputRestoreJSON.addEventListener("change", (e) => {
            const file = e.target.files[0];
            if (!file) return;

            const reader = new FileReader();
            reader.onload = (event) => {
                const success = window.ppdbStore.restoreJSON(event.target.result);
                if (success) {
                    showToast("Database sistem PPDB berhasil dipulihkan dari cadangan.", "success");
                    loadSettingsForm();
                } else {
                    showToast("Format file backup tidak valid.", "error");
                }
            };
            reader.readAsText(file);
        });
    }

    if (btnResetDefault) {
        btnResetDefault.addEventListener("click", () => {
            if (confirm("PERINGATAN: Apakah Anda yakin ingin mereset seluruh data kembali ke 35 Mock Data awal? Semua perubahan baru akan ditimpa.")) {
                window.ppdbStore.resetToDefault();
                showToast("Sistem telah direset ke mock data simulasi awal.", "success");
                refreshCurrentView();
            }
        });
    }
}

function loadSettingsForm() {
    const settings = window.ppdbStore.getSettings();
    const quotas = window.ppdbStore.getQuotas();

    if (document.getElementById("setNamaSekolah")) document.getElementById("setNamaSekolah").value = settings.namaSekolah || "";
    if (document.getElementById("setNpsn")) document.getElementById("setNpsn").value = settings.npsn || "";
    if (document.getElementById("setAlamat")) document.getElementById("setAlamat").value = settings.alamat || "";
    if (document.getElementById("setTelepon")) document.getElementById("setTelepon").value = settings.telepon || "";
    if (document.getElementById("setEmail")) document.getElementById("setEmail").value = settings.email || "";
    if (document.getElementById("setKepsek")) document.getElementById("setKepsek").value = settings.kepalaSekolah || "";
    if (document.getElementById("setNipKepsek")) document.getElementById("setNipKepsek").value = settings.nipKepalaSekolah || "";

    if (document.getElementById("setQuotaZonasi")) document.getElementById("setQuotaZonasi").value = quotas.zonasi || 150;
    if (document.getElementById("setQuotaPrestasi")) document.getElementById("setQuotaPrestasi").value = quotas.prestasi || 90;
    if (document.getElementById("setQuotaAfirmasi")) document.getElementById("setQuotaAfirmasi").value = quotas.afirmasi || 45;
    if (document.getElementById("setQuotaMutasi")) document.getElementById("setQuotaMutasi").value = quotas.perpindahan || 15;
}

// --- CRUD Modals & Form Actions ---

let editStudentId = null;
let deleteStudentId = null;

function setupModals() {
    // Form Tambah / Edit Pendaftar
    const formStudent = document.getElementById("formStudentModal");
    if (formStudent) {
        formStudent.addEventListener("submit", (e) => {
            e.preventDefault();
            const studentData = {
                nama: document.getElementById("inputNama").value,
                nisn: document.getElementById("inputNisn").value,
                nik: document.getElementById("inputNik").value,
                jenisKelamin: document.getElementById("inputJk").value,
                tempatLahir: document.getElementById("inputTempatLahir").value,
                tanggalLahir: document.getElementById("inputTanggalLahir").value,
                asalSekolah: document.getElementById("inputAsalSekolah").value,
                jalur: document.getElementById("inputJalur").value,
                jarakMeter: parseInt(document.getElementById("inputJarak").value) || 500,
                nilaiRapor: parseFloat(document.getElementById("inputNilaiRapor").value) || 0,
                nilaiPrestasi: parseFloat(document.getElementById("inputNilaiPrestasi").value) || 0,
                telepon: document.getElementById("inputTelepon").value,
                alamat: document.getElementById("inputAlamat").value,
                namaOrtu: document.getElementById("inputNamaOrtu").value,
                pekerjaanOrtu: document.getElementById("inputPekerjaanOrtu").value
            };

            if (editStudentId) {
                window.ppdbStore.updatePendaftar(editStudentId, studentData);
                showToast(`Data siswa ${studentData.nama} berhasil diperbarui.`, "success");
            } else {
                const added = window.ppdbStore.addPendaftar(studentData);
                showToast(`Calon siswa baru ${added.nama} berhasil ditambahkan (${added.noDaftar}).`, "success");
            }

            closeModal("modalStudentForm");
            renderPendaftarTable();
        });
    }

    // Modal Konfirmasi Hapus
    const btnConfirmDelete = document.getElementById("btnConfirmDeleteStudent");
    if (btnConfirmDelete) {
        btnConfirmDelete.addEventListener("click", () => {
            if (deleteStudentId) {
                const s = window.ppdbStore.getPendaftarById(deleteStudentId);
                const sName = s ? s.nama : "Calon siswa";
                window.ppdbStore.deletePendaftar(deleteStudentId);
                showToast(`Data siswa "${sName}" berhasil dihapus dari sistem PPDB.`, "success");
                closeModal("modalConfirmDelete");
                deleteStudentId = null;
                renderPendaftarTable();
                updateDashboardMetrics();
            }
        });
    }
}

function openAddModal() {
    editStudentId = null;
    document.getElementById("modalStudentFormTitle").textContent = "Tambah Calon Siswa Baru";
    document.getElementById("formStudentModal").reset();
    document.getElementById("inputNilaiPrestasiGroup").style.display = "none";

    document.getElementById("inputJalur").onchange = (e) => {
        document.getElementById("inputNilaiPrestasiGroup").style.display = e.target.value === "Prestasi" ? "block" : "none";
    };

    openModal("modalStudentForm");
}

function openEditModal(id) {
    const student = window.ppdbStore.getPendaftarById(id);
    if (!student) return;

    editStudentId = id;
    document.getElementById("modalStudentFormTitle").textContent = `Edit Data Siswa - ${student.noDaftar}`;

    document.getElementById("inputNama").value = student.nama;
    document.getElementById("inputNisn").value = student.nisn;
    document.getElementById("inputNik").value = student.nik || "";
    document.getElementById("inputJk").value = student.jenisKelamin;
    document.getElementById("inputTempatLahir").value = student.tempatLahir || "";
    document.getElementById("inputTanggalLahir").value = student.tanggalLahir || "";
    document.getElementById("inputAsalSekolah").value = student.asalSekolah;
    document.getElementById("inputJalur").value = student.jalur;
    document.getElementById("inputJarak").value = student.jarakMeter || 500;
    document.getElementById("inputNilaiRapor").value = student.nilaiRapor;
    document.getElementById("inputNilaiPrestasi").value = student.nilaiPrestasi || 0;
    document.getElementById("inputTelepon").value = student.telepon || "";
    document.getElementById("inputAlamat").value = student.alamat || "";
    document.getElementById("inputNamaOrtu").value = student.namaOrtu || "";
    document.getElementById("inputPekerjaanOrtu").value = student.pekerjaanOrtu || "";

    const groupPrestasi = document.getElementById("inputNilaiPrestasiGroup");
    groupPrestasi.style.display = student.jalur === "Prestasi" ? "block" : "none";
    document.getElementById("inputJalur").onchange = (e) => {
        groupPrestasi.style.display = e.target.value === "Prestasi" ? "block" : "none";
    };

    openModal("modalStudentForm");
}

function openDetailModal(id) {
    const student = window.ppdbStore.getPendaftarById(id);
    if (!student) return;

    document.getElementById("detailNama").textContent = student.nama;
    document.getElementById("detailNoDaftar").textContent = student.noDaftar;
    document.getElementById("detailNisn").textContent = student.nisn;
    document.getElementById("detailNik").textContent = student.nik || "-";
    document.getElementById("detailTtl").textContent = `${student.tempatLahir || "-"}, ${student.tanggalLahir || "-"}`;
    document.getElementById("detailJk").textContent = student.jenisKelamin;
    document.getElementById("detailAsalSekolah").textContent = student.asalSekolah;
    document.getElementById("detailJalur").textContent = student.jalur;
    document.getElementById("detailJalur").className = `badge badge-${student.jalur.toLowerCase()}`;
    document.getElementById("detailJarak").textContent = `${student.jarakMeter} meter`;
    document.getElementById("detailNilaiRapor").textContent = student.nilaiRapor.toFixed(2);
    document.getElementById("detailNilaiPrestasi").textContent = (student.nilaiPrestasi || 0).toFixed(2);
    document.getElementById("detailSkorAkhir").textContent = student.skorAkhir.toFixed(2);
    document.getElementById("detailStatusVerif").innerHTML = getStatusBadge(student.statusVerifikasi);
    document.getElementById("detailStatusSeleksi").innerHTML = getSeleksiBadge(student.statusSeleksi);
    document.getElementById("detailTelepon").textContent = student.telepon || "-";
    document.getElementById("detailAlamat").textContent = student.alamat || "-";
    document.getElementById("detailOrtu").textContent = `${student.namaOrtu || "-"} (${student.pekerjaanOrtu || "-"})`;
    document.getElementById("detailCatatanVerif").textContent = student.catatanVerifikasi || "-";

    openModal("modalDetailStudent");
}

function openDeleteModal(id) {
    const student = window.ppdbStore.getPendaftarById(id);
    if (!student) return;

    deleteStudentId = id;
    const nameEl = document.getElementById("deleteStudentName");
    const metaEl = document.getElementById("deleteStudentMeta");
    if (nameEl) nameEl.textContent = `${student.nama} (${student.noDaftar})`;
    if (metaEl) metaEl.textContent = `NISN: ${student.nisn} • Asal: ${student.asalSekolah} • Jalur: ${student.jalur} • Skor: ${student.skorAkhir.toFixed(2)}`;
    openModal("modalConfirmDelete");
}

function openDocPreview(docType) {
    const titles = {
        kk: "Kartu Keluarga (KK) Asli",
        akta: "Akta Kelahiran",
        skl: "Surat Keterangan Lulus (SKL) / Ijazah SMP",
        ktp: "Kartu Identitas Orang Tua / KTP",
        prestasi: "Sertifikat Piagam Prestasi Kejuaraan"
    };

    document.getElementById("docPreviewModalTitle").textContent = titles[docType] || "Pratinjau Berkas";
    openModal("modalDocPreview");
}

// --- Modal Helper Functions ---

function openModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) modal.classList.add("show");
}

function closeModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) modal.classList.remove("show");
}

// --- Sidebar Toggle Helper (Desktop Collapse & Mobile Drawer) ---

function setupSidebarToggle() {
    const btnToggle = document.getElementById("btnToggleSidebar");
    const sidebar = document.getElementById("appSidebar");
    const overlay = document.getElementById("sidebarOverlay");
    const appWrapper = document.getElementById("appWrapper");

    if (btnToggle) {
        btnToggle.addEventListener("click", () => {
            const isMobile = window.innerWidth <= 1024;
            if (isMobile) {
                if (sidebar) sidebar.classList.toggle("open");
                if (overlay) overlay.classList.toggle("active");
            } else {
                if (appWrapper) appWrapper.classList.toggle("sidebar-collapsed");
            }
        });
    }

    if (overlay) {
        overlay.addEventListener("click", () => {
            closeMobileSidebar();
        });
    }

    // Keyboard ESC to close any open modal
    window.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
            document.querySelectorAll(".modal-backdrop.show").forEach(m => m.classList.remove("show"));
            closeMobileSidebar();
        }
    });

    // Close modal when clicking backdrop outside dialog
    document.querySelectorAll(".modal-backdrop").forEach(backdrop => {
        backdrop.addEventListener("click", (e) => {
            if (e.target === backdrop) {
                backdrop.classList.remove("show");
            }
        });
    });
}

function closeMobileSidebar() {
    const sidebar = document.getElementById("appSidebar");
    const overlay = document.getElementById("sidebarOverlay");
    if (sidebar) sidebar.classList.remove("open");
    if (overlay) overlay.classList.remove("active");
}

// --- Badge Render Helpers ---

function getStatusBadge(status) {
    if (status === "Terverifikasi") {
        return `<span class="badge badge-verified">✓ Terverifikasi</span>`;
    } else if (status === "Menunggu") {
        return `<span class="badge badge-pending">⏳ Menunggu</span>`;
    } else if (status === "Ditolak") {
        return `<span class="badge badge-rejected">✕ Ditolak</span>`;
    }
    return `<span class="badge badge-pending">${status}</span>`;
}

function getSeleksiBadge(status) {
    if (status === "Diterima") {
        return `<span class="badge badge-accepted">🎓 Diterima</span>`;
    } else if (status === "Cadangan") {
        return `<span class="badge badge-reserve">📋 Cadangan</span>`;
    } else if (status === "Tidak Diterima") {
        return `<span class="badge badge-rejected">✕ Tidak Lulus</span>`;
    }
    return `<span class="badge badge-pending">⏳ Menunggu</span>`;
}

function escapeHtml(string) {
    if (!string) return "";
    return String(string)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

// --- Toast Notification Helper ---

function showToast(message, type = "success") {
    const container = document.getElementById("toastContainer");
    if (!container) return;

    const toast = document.createElement("div");
    toast.className = `toast toast-${type}`;

    const icon = type === "success" 
        ? `<svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>`
        : (type === "error" 
            ? `<svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>`
            : `<svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>`);

    toast.innerHTML = `
        ${icon}
        <div style="flex: 1;">${message}</div>
    `;

    container.appendChild(toast);

    setTimeout(() => {
        toast.style.opacity = "0";
        toast.style.transform = "translateY(20px)";
        setTimeout(() => toast.remove(), 300);
    }, 3800);
}
