'use client';

import { useEffect, useState, useCallback } from 'react';
import BedUnit, { isMachineDamagedOrRepaired } from '@/components/BedUnit';
import { getBedCategory } from '@/lib/bedUtils';
import BedModal from '@/components/BedModal';

interface Bed {
  id: string;
  bedCode: string;
  floor: number;
  section: string;
  position: number;
  status: 'AVAILABLE' | 'OCCUPIED' | 'MAINTENANCE';
  patientName?: string | null;
  patientId?: string | null;
  notes?: string | null;
  machine?: {
    id: string;
    machineCode: string;
    status: 'AVAILABLE' | 'IN_USE' | 'MAINTENANCE';
    notes?: string | null;
  } | null;
}

export default function Lantai3Page() {
  const [beds, setBeds] = useState<Bed[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedBed, setSelectedBed] = useState<Bed | null>(null);

  const fetchBeds = useCallback(async () => {
    try {
      const res = await fetch('/api/beds?floor=3');
      const data = await res.json();
      setBeds(data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchBeds();
  }, [fetchBeds]);

  const getBed = (code: string) => beds.find((b) => b.bedCode === code);

  const handleSave = (updated: Bed) => {
    setBeds((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
    fetchBeds(); // Reload beds to ensure machine statuses sync
  };

  const clearAllBeds = async () => {
    if (!confirm('AWAS! Anda yakin ingin mengosongkan SEMUA bed di Lantai 3 khusus pada HARI INI? Jadwal esok hari tidak akan terhapus.')) return;
    const pwd = prompt('Ketik "KOSONG" untuk melanjutkan:');
    if (pwd !== 'KOSONG') return;
    
    try {
      const d = new Date();
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      const todayStr = `${y}-${m}-${day}`;

      const res = await fetch('/api/beds/clear', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ floor: 3, date: todayStr })
      });
      if (!res.ok) throw new Error('Gagal mengosongkan bed');
      alert('Semua bed di Lantai 3 pada hari ini berhasil dikosongkan.');
      fetchBeds();
    } catch (e: any) {
      alert(e.message);
    }
  };

  const stats = {
    available: beds.filter((b) => b.status === 'AVAILABLE' && !isMachineDamagedOrRepaired(b.machine)).length,
    occupied: beds.filter((b) => b.status === 'OCCUPIED' && !isMachineDamagedOrRepaired(b.machine)).length,
    maintenance: beds.filter((b) => b.status === 'MAINTENANCE' || isMachineDamagedOrRepaired(b.machine)).length,
    rusak: beds.filter((b) => b.machine && b.machine.status === 'MAINTENANCE').length,
    repair: beds.filter((b) => b.status === 'MAINTENANCE' || (b.machine && b.machine.status === 'AVAILABLE' && b.machine.notes && b.machine.notes.startsWith('[REPAIRED]'))).length,
    quota: beds.filter((b) => getBedCategory(b.bedCode, 3) === 'QUOTA').length,
    backup: beds.filter((b) => getBedCategory(b.bedCode, 3) === 'BACKUP').length,
  };

  if (loading) {
    return (
      <>
        <div className="topbar">
          <div className="topbar-title">Lantai 3 — Peta Ruangan</div>
        </div>
        <div className="page-container" style={{ textAlign: 'center', paddingTop: 60 }}>
          <div className="spinner spinner-dark" style={{ margin: '0 auto 12px' }} />
          <p style={{ color: '#64748b', fontSize: 13 }}>Memuat data tempat tidur...</p>
        </div>
      </>
    );
  }

  const B = (code: string) => {
    const bed = getBed(code);
    if (!bed) return <div style={{ width: 72, height: 22 }} />;
    return <BedUnit bed={bed} onClick={setSelectedBed} />;
  };

  return (
    <>
      <div className="topbar">
        <div>
          <div className="topbar-title">Lantai 3 — Peta Ruangan</div>
          <div className="topbar-date">Klinik Utama Jakarta Kidney Center</div>
        </div>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <button 
            onClick={clearAllBeds} 
            style={{ padding: '8px 16px', background: '#fee2e2', border: '1px solid #f87171', color: '#ef4444', borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6, transition: 'all 0.15s' }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/></svg>
            Kosongkan Semua Bed
          </button>
          <div className="floor-legend">
            <div className="legend-item">
              <div className="legend-dot" style={{ background: '#ecfdf5', border: '1.5px solid #a7f3d0' }} />
              Tersedia ({stats.available})
            </div>
            <div className="legend-item">
              <div className="legend-dot" style={{ background: '#fef2f2', border: '1.5px solid #fecaca' }} />
              Terisi ({stats.occupied})
            </div>
            <div className="legend-item">
              <div className="legend-dot" style={{ background: '#ffedd5', border: '1.5px solid #ea580c' }} />
              Mesin Rusak ({stats.rusak})
            </div>
            <div className="legend-item">
              <div className="legend-dot" style={{ background: '#fffbeb', border: '1.5px solid #fde68a' }} />
              Perawatan / Repair ({stats.repair})
            </div>
          </div>
        </div>
      </div>

      <div className="page-container">
        <div className="page-header">
          <h1 className="page-title">Lantai 3</h1>
          <p className="page-subtitle">DIALYSIS BED AND MACHINE MANAGEMENT — Klinik Utama Jakarta Kidney Center Lantai 3</p>
        </div>

        {/* Mobile Legend */}
        <div className="mobile-legend">
          <div className="legend-item"><div className="legend-dot" style={{ background: '#ecfdf5', border: '1.5px solid #a7f3d0' }} />Tersedia ({stats.available})</div>
          <div className="legend-item"><div className="legend-dot" style={{ background: '#fef2f2', border: '1.5px solid #fecaca' }} />Terisi ({stats.occupied})</div>
          <div className="legend-item"><div className="legend-dot" style={{ background: '#ffedd5', border: '1.5px solid #ea580c' }} />Mesin Rusak ({stats.rusak})</div>
          <div className="legend-item"><div className="legend-dot" style={{ background: '#fffbeb', border: '1.5px solid #fde68a' }} />Perawatan / Repair ({stats.repair})</div>
        </div>

        {/* Stats Cards - Relocated to the top for consistency and clinical visibility */}
        <div style={{ display: 'flex', gap: 12, marginBottom: 20, flexWrap: 'wrap' }}>
          <div className="stat-card" style={{ padding: '12px 18px', minWidth: 140, flex: '1 1 140px' }}>
            <div className="stat-card-icon" style={{ background: 'linear-gradient(135deg, #1e6fa6, #2d8fd6)', width: 36, height: 36 }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2">
                <path d="M2 10h20v10H2zM2 10V6a2 2 0 012-2h16a2 2 0 012 2v4"/>
              </svg>
            </div>
            <div>
              <div className="stat-card-value" style={{ fontSize: 20 }}>{beds.length}</div>
              <div className="stat-card-label">Total Bed</div>
              <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>
                Quota {stats.quota} · Back Up {stats.backup}
              </div>
            </div>
          </div>

          <div className="stat-card" style={{ padding: '12px 18px', minWidth: 140, flex: '1 1 140px' }}>
            <div className="stat-card-icon" style={{ background: 'linear-gradient(135deg, #10b981, #34d399)', width: 36, height: 36 }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2">
                <path d="M22 11.08V12a10 10 0 11-5.93-9.14M22 4L12 14.01l-3-3"/>
              </svg>
            </div>
            <div>
              <div className="stat-card-value" style={{ fontSize: 20, color: '#10b981' }}>{stats.available}</div>
              <div className="stat-card-label">Tersedia</div>
            </div>
          </div>

          <div className="stat-card" style={{ padding: '12px 18px', minWidth: 140, flex: '1 1 140px' }}>
            <div className="stat-card-icon" style={{ background: 'linear-gradient(135deg, #ef4444, #f87171)', width: 36, height: 36 }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2">
                <path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2M12 11a4 4 0 100-8 4 4 0 000 8z"/>
              </svg>
            </div>
            <div>
              <div className="stat-card-value" style={{ fontSize: 20, color: '#ef4444' }}>{stats.occupied}</div>
              <div className="stat-card-label">Terisi</div>
            </div>
          </div>

          <div className="stat-card" style={{ padding: '12px 18px', minWidth: 140, flex: '1 1 140px' }}>
            <div className="stat-card-icon" style={{ background: 'linear-gradient(135deg, #f59e0b, #fbbf24)', width: 36, height: 36 }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2">
                <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4"/>
              </svg>
            </div>
            <div>
              <div className="stat-card-value" style={{ fontSize: 20, color: '#f59e0b' }}>{stats.maintenance}</div>
              <div className="stat-card-label">Perawatan</div>
            </div>
          </div>
        </div>

        <div className="floor-map-container">
          <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.05em', textTransform: 'uppercase', marginBottom: 2 }}>
            DIALYSIS BED AND MACHINE MANAGEMENT
          </div>
          <div style={{ fontSize: 10, fontWeight: 600, color: '#475569', marginBottom: 20 }}>
            KLINIK UTAMA JAKARTA KIDNEY CENTER Lantai 3
          </div>

          <div style={{ minWidth: 720 }}>
            {/* ===== MIDDLE BED ROWS (3 SECTIONS) ===== */}
            <div style={{ display: 'flex', gap: 16, alignItems: 'stretch', marginBottom: 20 }}>

              {/* Papila Room — Left (6 beds in 2x3 grid layout) */}
              <div className="bed-section" style={{ flex: 1, padding: 12, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                <div className="bed-section-label" style={{ textAlign: 'center', width: '100%' }}>PAPILA ROOM</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px 80px', justifyItems: 'center', width: 'fit-content' }}>
                  {B('B29')}{B('B30')}
                  {B('B28')}{B('B31')}
                  {B('B27')}{B('B32')}
                </div>
              </div>

              {/* Medula Room — Center (4 beds in 2x3 grid layout) */}
              <div className="bed-section" style={{ flex: 1, padding: 12, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                <div className="bed-section-label" style={{ textAlign: 'center', width: '100%' }}>MEDULA ROOM</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px 80px', justifyItems: 'center', width: 'fit-content' }}>
                  <div style={{ width: 72, height: 22 }} /><div style={{ width: 72, height: 22 }} />
                  {B('T34')}{B('T35')}
                  {B('T33')}{B('A36')}
                </div>
              </div>

              {/* Korteks Room — Right (3 beds in 2x3 grid layout) */}
              <div className="bed-section" style={{ flex: 1, padding: 12, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                <div className="bed-section-label" style={{ textAlign: 'center', width: '100%' }}>KORTEKS ROOM</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px 80px', justifyItems: 'center', width: 'fit-content', height: '100%', minHeight: 120 }}>
                  <div style={{ width: 72, height: 22 }} />{B('BB39')}
                  {B('BB38')}<div style={{ width: 72, height: 22 }} />
                  {B('AB37')}<div style={{ width: 72, height: 22 }} />
                </div>
              </div>
            </div>

            {/* ===== BOTTOM ROW: Doctor Room + Nurse Station ===== */}
            <div style={{ display: 'flex', gap: 16, alignItems: 'stretch' }}>
              {/* Doctor Consultation & CAPD Room — bottom left */}
              <div className="bed-section" style={{ flex: 1, padding: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 80 }}>
                <div className="doctor-room" style={{ width: '100%', height: 80, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <div style={{ textAlign: 'center', fontSize: 11, fontWeight: 700 }}>
                    <div style={{ color: '#1e3a8a' }}>Doctor</div>
                    <div style={{ color: '#1e3a8a' }}><span style={{ color: '#1e3a8a' }}>Consultation & </span><span style={{ color: '#991b1b', fontWeight: 800 }}>CAPD</span></div>
                    <div style={{ color: '#1e3a8a' }}>Room</div>
                  </div>
                </div>
              </div>

              {/* Nurse Station — bottom center oval */}
              <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 80 }}>
                <div className="nurse-station" style={{ width: '100%', height: 80, borderRadius: '40px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <span style={{ fontSize: 12, fontWeight: 700 }}>Nurse Station</span>
                </div>
              </div>

              {/* Empty space right to align the grid */}
              <div style={{ flex: 1 }} />
            </div>
          </div>
        </div>
      </div>

      {/* Bed Modal */}
      {selectedBed && (
        <BedModal
          bed={selectedBed}
          onClose={() => setSelectedBed(null)}
          onSave={handleSave}
        />
      )}
    </>
  );
}
