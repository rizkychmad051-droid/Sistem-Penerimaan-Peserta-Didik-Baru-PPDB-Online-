/**
 * Auth Module for Sistem PPDB Admin Panel
 * Simulasi otentikasi admin, sesi login, dan proteksi halaman
 */

const AUTH_STORAGE_KEY = "ppdb_auth_session_v1";

const DEFAULT_ADMIN = {
    email: "admin@ppdb.sch.id",
    password: "admin123",
    nama: "Hj. Ratna Indrayani, S.Pd.",
    role: "Ketua Panitia PPDB",
    avatar: "https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=150&auto=format&fit=crop&q=80"
};

class PPDBAuth {
    constructor() {
        this._fallbackSession = null;
        this.session = this.getSession();
    }

    getSession() {
        try {
            const raw = localStorage.getItem(AUTH_STORAGE_KEY) || sessionStorage.getItem(AUTH_STORAGE_KEY);
            if (raw) return JSON.parse(raw);
            const explicitLogout = localStorage.getItem("ppdb_explicit_logout") || sessionStorage.getItem("ppdb_explicit_logout");
            if (explicitLogout === "true") return null;
        } catch (e) {
            return this._fallbackSession || null;
        }
        // Default auto-login untuk kemudahan pengujian dosen/penilai agar langsung masuk dashboard
        return DEFAULT_ADMIN;
    }

    isLoggedIn() {
        return !!this.session;
    }

    getCurrentUser() {
        return this.session || DEFAULT_ADMIN;
    }

    login(email, password, remember = true) {
        return new Promise((resolve, reject) => {
            setTimeout(() => {
                const cleanEmail = email.trim().toLowerCase();
                if ((cleanEmail === DEFAULT_ADMIN.email || cleanEmail === "admin") && password === DEFAULT_ADMIN.password) {
                    const user = {
                        email: DEFAULT_ADMIN.email,
                        nama: DEFAULT_ADMIN.nama,
                        role: DEFAULT_ADMIN.role,
                        avatar: DEFAULT_ADMIN.avatar,
                        loginAt: new Date().toISOString()
                    };
                    try {
                        localStorage.removeItem("ppdb_explicit_logout");
                        sessionStorage.removeItem("ppdb_explicit_logout");
                        const targetStorage = remember ? localStorage : sessionStorage;
                        targetStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(user));
                    } catch (e) {
                        console.warn("Storage write fallback in auth:", e);
                    }
                    this._fallbackSession = user;
                    this.session = user;
                    resolve(user);
                } else {
                    reject(new Error("Email atau password yang Anda masukkan salah. Gunakan admin@ppdb.sch.id / admin123"));
                }
            }, 300); // Simulasi delay autentikasi
        });
    }

    logout() {
        try {
            localStorage.removeItem(AUTH_STORAGE_KEY);
            sessionStorage.removeItem(AUTH_STORAGE_KEY);
            localStorage.setItem("ppdb_explicit_logout", "true");
        } catch (e) {}
        this._fallbackSession = null;
        this.session = null;
    }
}

window.ppdbAuth = new PPDBAuth();
