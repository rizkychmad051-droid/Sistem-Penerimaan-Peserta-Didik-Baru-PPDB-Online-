/**
 * Auth Module for Sistem PPDB Admin Panel
 * Simulasi otentikasi admin, sesi login, dan proteksi halaman
 */

const AUTH_STORAGE_KEY = "ppdb_auth_session_v1";

const DEFAULT_ADMIN = {
    email: "rizky123@gmail.com",
    password: "admin123",
    nama: "Rizky Achmad",
    role: "Ketua Panitia PPDB",
    avatar: ""
};

class PPDBAuth {
    constructor() {
        this._fallbackSession = null;
        this.session = this.getSession();
    }

    getSession() {
        try {
            const raw = localStorage.getItem(AUTH_STORAGE_KEY) || sessionStorage.getItem(AUTH_STORAGE_KEY);
            if (raw) {
                const parsed = JSON.parse(raw);
                if (parsed && (parsed.email === "admin@ppdb.sch.id" || (parsed.nama && parsed.nama.includes("Ratna")))) {
                    parsed.email = DEFAULT_ADMIN.email;
                    parsed.nama = DEFAULT_ADMIN.nama;
                    parsed.avatar = DEFAULT_ADMIN.avatar;
                    try {
                        if (localStorage.getItem(AUTH_STORAGE_KEY)) {
                            localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(parsed));
                        }
                        if (sessionStorage.getItem(AUTH_STORAGE_KEY)) {
                            sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(parsed));
                        }
                    } catch {}
                }
                return parsed;
            }
            const explicitLogout = localStorage.getItem("ppdb_explicit_logout") || sessionStorage.getItem("ppdb_explicit_logout");
            if (explicitLogout === "true") return null;
        } catch (e) {
            return this._fallbackSession || null;
        }
        return null;
    }

    isLoggedIn() {
        return !!this.session;
    }

    getCurrentUser() {
        return this.session || DEFAULT_ADMIN;
    }

    async login(email, password, remember = true) {
        const useApi = typeof window !== "undefined" && window.location && window.location.protocol.startsWith("http");
        if (useApi) {
            try {
                const res = await fetch("/api/auth/login", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ email, password })
                });
                const payload = await res.json().catch(() => ({}));
                if (!res.ok) {
                    throw new Error(payload.error || "Email atau password salah.");
                }
                try {
                    localStorage.removeItem("ppdb_explicit_logout");
                    sessionStorage.removeItem("ppdb_explicit_logout");
                    const targetStorage = remember ? localStorage : sessionStorage;
                    targetStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(payload));
                } catch (e) {
                    console.warn("Storage write fallback in auth:", e);
                }
                this._fallbackSession = payload;
                this.session = payload;
                return payload;
            } catch (err) {
                if (err instanceof TypeError) {
                    console.warn("Auth API unreachable, using offline fallback.");
                } else {
                    throw err;
                }
            }
        }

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
                    reject(new Error("Email atau password yang Anda masukkan salah. Gunakan rizky123@gmail.com / admin123"));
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
