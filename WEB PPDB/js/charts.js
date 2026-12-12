/**
 * Chart.js Visualizations for Sistem PPDB Dashboard
 * Line chart tren harian & Doughnut chart distribusi jalur seleksi
 */

class PPDBCharts {
    constructor() {
        this.trendChart = null;
        this.jalurChart = null;
    }

    init() {
        this.renderTrendChart();
        this.renderJalurChart();

        // Re-render saat ukuran window berubah agar responsif
        window.addEventListener("resize", () => {
            if (this.trendChart) this.trendChart.resize();
            if (this.jalurChart) this.jalurChart.resize();
        });
    }

    renderTrendChart() {
        if (typeof Chart === "undefined") {
            console.warn("Chart.js belum dimuat.");
            return;
        }
        const canvas = document.getElementById("chartTrendPendaftaran");
        if (!canvas) return;

        const ctx = canvas.getContext("2d");
        const trendData = window.ppdbStore.getDailyTrends();

        // Create gradient fill
        const gradient = ctx.createLinearGradient(0, 0, 0, 280);
        gradient.addColorStop(0, "rgba(59, 130, 246, 0.45)");
        gradient.addColorStop(0.6, "rgba(59, 130, 246, 0.15)");
        gradient.addColorStop(1, "rgba(59, 130, 246, 0.0)");

        if (this.trendChart) {
            this.trendChart.destroy();
        }

        this.trendChart = new Chart(ctx, {
            type: "line",
            data: {
                labels: trendData.labels,
                datasets: [{
                    label: "Jumlah Pendaftar",
                    data: trendData.counts,
                    borderColor: "#3b82f6",
                    borderWidth: 3,
                    pointBackgroundColor: "#60a5fa",
                    pointBorderColor: "#ffffff",
                    pointBorderWidth: 2,
                    pointRadius: 4,
                    pointHoverRadius: 6,
                    fill: true,
                    backgroundColor: gradient,
                    tension: 0.35
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        display: false
                    },
                    tooltip: {
                        backgroundColor: "rgba(15, 23, 42, 0.85)",
                        titleColor: "#f8fafc",
                        bodyColor: "#93c5fd",
                        borderColor: "rgba(255, 255, 255, 0.15)",
                        borderWidth: 1,
                        padding: 12,
                        boxPadding: 6,
                        usePointStyle: true,
                        callbacks: {
                            label: function(context) {
                                return ` ${context.parsed.y} Pendaftar Baru`;
                            }
                        }
                    }
                },
                scales: {
                    x: {
                        grid: {
                            color: "rgba(255, 255, 255, 0.06)",
                            drawBorder: false
                        },
                        ticks: {
                            color: "rgba(255, 255, 255, 0.65)",
                            font: { family: "'Plus Jakarta Sans', sans-serif", size: 11 }
                        }
                    },
                    y: {
                        beginAtZero: true,
                        grid: {
                            color: "rgba(255, 255, 255, 0.06)",
                            drawBorder: false
                        },
                        ticks: {
                            color: "rgba(255, 255, 255, 0.65)",
                            stepSize: 1,
                            font: { family: "'Plus Jakarta Sans', sans-serif", size: 11 }
                        }
                    }
                }
            }
        });
    }

    renderJalurChart() {
        if (typeof Chart === "undefined") {
            console.warn("Chart.js belum dimuat.");
            return;
        }
        const canvas = document.getElementById("chartDistribusiJalur");
        if (!canvas) return;

        const ctx = canvas.getContext("2d");
        const distData = window.ppdbStore.getJalurDistribution();

        if (this.jalurChart) {
            this.jalurChart.destroy();
        }

        const colors = [
            "#06b6d4", // Zonasi (Cyan)
            "#f59e0b", // Prestasi (Amber)
            "#8b5cf6", // Afirmasi (Purple)
            "#10b981"  // Perpindahan (Emerald)
        ];

        this.jalurChart = new Chart(ctx, {
            type: "doughnut",
            data: {
                labels: distData.labels,
                datasets: [{
                    data: distData.data,
                    backgroundColor: colors,
                    borderColor: "rgba(15, 23, 42, 0.8)",
                    borderWidth: 3,
                    hoverOffset: 6
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                cutout: "70%",
                plugins: {
                    legend: {
                        position: "bottom",
                        labels: {
                            color: "rgba(255, 255, 255, 0.75)",
                            font: { family: "'Plus Jakarta Sans', sans-serif", size: 12 },
                            padding: 14,
                            usePointStyle: true,
                            pointStyle: "circle"
                        }
                    },
                    tooltip: {
                        backgroundColor: "rgba(15, 23, 42, 0.85)",
                        titleColor: "#f8fafc",
                        bodyColor: "#e2e8f0",
                        borderColor: "rgba(255, 255, 255, 0.15)",
                        borderWidth: 1,
                        padding: 10,
                        callbacks: {
                            label: function(context) {
                                const total = context.dataset.data.reduce((a, b) => a + b, 0);
                                const val = context.parsed;
                                const pct = total > 0 ? ((val / total) * 100).toFixed(1) : 0;
                                return ` ${context.label}: ${val} Siswa (${pct}%)`;
                            }
                        }
                    }
                }
            }
        });
    }

    updateAll() {
        this.renderTrendChart();
        this.renderJalurChart();
    }
}

window.ppdbCharts = new PPDBCharts();
